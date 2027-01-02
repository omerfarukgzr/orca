import { app, BrowserWindow, ipcMain, shell, type WebContents } from 'electron'
import { chmodSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type { NativeSettingsProjection } from '../../main/core-desktop/native-settings-projection'
import { createBoundedLogFileWriter } from '../../main/observability/bounded-log-file-writer'
import { readCustomFeatureState } from '../features'
import { installEventLogSink, logEvent } from './custom-log'
import { followWindowPlace } from './window-geometry'
import {
  EVENT_LOG_BATCH_CHANNEL,
  EVENT_LOG_BATCH_MS,
  EVENT_LOG_REVEAL_CHANNEL,
  EVENT_LOG_DIR,
  EVENT_LOG_FEATURE_ID,
  EVENT_LOG_FILE,
  EVENT_LOG_MAX_BYTES,
  EVENT_LOG_MAX_FILES,
  formatEventLine,
  isEventLogEnabled,
  sanitizeRendererLine,
  type EventLine
} from './event-log-types'

const MAX_LINES_PER_BATCH = 500

type BoundedLogFileWriter = ReturnType<typeof createBoundedLogFileWriter>

let writer: BoundedLogFileWriter | null = null
let writerFailed = false
let settingsSource: (() => object | null | undefined) | null = null
let registered = false

export function eventLogFilePath(): string {
  return join(app.getPath('userData'), EVENT_LOG_DIR, EVENT_LOG_FILE)
}

// Created on first write: userData can still move (dev/profile paths) before the app is ready.
function getWriter(): BoundedLogFileWriter | null {
  if (writer || writerFailed) {
    return writer
  }
  try {
    const filePath = eventLogFilePath()
    mkdirSync(join(filePath, '..'), { recursive: true, mode: 0o700 })
    chmodSync(join(filePath, '..'), 0o700)
    writer = createBoundedLogFileWriter({
      filePath,
      maxBytes: EVENT_LOG_MAX_BYTES,
      maxFiles: EVENT_LOG_MAX_FILES,
      batchWindowMs: EVENT_LOG_BATCH_MS,
      formatDroppedLine: (dropped) =>
        formatEventLine({
          ts: new Date().toISOString(),
          seq: 0,
          proc: 'main',
          src: 'orca',
          kind: 'error',
          event: 'event-log-dropped',
          data: { dropped }
        })
    })
  } catch {
    // A log that cannot open must never break the app.
    writerFailed = true
  }
  return writer
}

function enabled(): boolean {
  return settingsSource === null || isEventLogEnabled(settingsSource())
}

function writeLine(line: EventLine): void {
  getWriter()?.write(formatEventLine(line))
}

function windowIdOf(contents: WebContents): number | undefined {
  try {
    return BrowserWindow.fromWebContents(contents)?.id
  } catch {
    return undefined
  }
}

function followWindow(window: BrowserWindow): void {
  const id = window.id
  logEvent('window', 'created', { win: id, title: window.getTitle() })
  followWindowPlace(window)
  window.once('closed', () => logEvent('window', 'closed', { win: id }))
}

/** Opens the event log in main: renderer batches, window lifecycle, crashes, flush on quit. */
export function registerEventLog(): void {
  if (registered) {
    return
  }
  registered = true
  installEventLogSink({ proc: 'main', write: writeLine, isEnabled: enabled })

  ipcMain.handle(EVENT_LOG_REVEAL_CHANNEL, async () => {
    const filePath = eventLogFilePath()
    await writer?.flush()
    shell.showItemInFolder(filePath)
    return filePath
  })

  ipcMain.on(EVENT_LOG_BATCH_CHANNEL, (event, lines: unknown) => {
    if (!enabled() || !Array.isArray(lines)) {
      return
    }
    const win = windowIdOf(event.sender)
    for (const raw of lines.slice(0, MAX_LINES_PER_BATCH)) {
      const line = sanitizeRendererLine(raw, win)
      if (line) {
        writeLine(line)
      }
    }
  })

  app.on('browser-window-created', (_event, window) => followWindow(window))
  app.on('render-process-gone', (_event, contents, details) => {
    logEvent('error', 'render-process-gone', {
      win: windowIdOf(contents),
      reason: details.reason,
      exitCode: details.exitCode
    })
    writer?.flushSync()
  })
  app.on('child-process-gone', (_event, details) => {
    logEvent('error', 'child-process-gone', {
      type: details.type,
      name: details.name,
      reason: details.reason,
      exitCode: details.exitCode
    })
  })
  app.on('before-quit', () => logEvent('window', 'app-quitting'))
  app.on('will-quit', () => writer?.close())
  process.once('exit', () => writer?.close())
}

function enabledFeatureMap(settings: object | null | undefined): Record<string, boolean> {
  const state = readCustomFeatureState(settings)
  // "Hepsini kapat" shows up as the `allOff` pseudo-feature.
  return {
    ...(state.enabled as Record<string, boolean> | undefined),
    allOff: state.allOff === true
  }
}

/** Which fork features were switched, as `{id: true|false}`; values of other settings are never logged. */
export function diffCustomFeatures(
  before: Record<string, boolean>,
  after: Record<string, boolean>
): Record<string, boolean> {
  const changed: Record<string, boolean> = {}
  for (const id of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (before[id] !== after[id] && typeof after[id] === 'boolean') {
      changed[id] = after[id]
    }
  }
  return changed
}

/** Reads the on/off switch from main's settings and logs which settings keys change. */
export function followEventLogSettings(nativeSettings: NativeSettingsProjection): void {
  settingsSource = () => nativeSettings.getSettings()
  let features = enabledFeatureMap(nativeSettings.getSettings())
  nativeSettings.onSettingsChanged((updates, settings) => {
    const keys = Object.keys(updates)
    if (keys.length === 0) {
      return
    }
    const data: Record<string, unknown> = { keys }
    if (keys.includes('customFeatures')) {
      const next = enabledFeatureMap(settings)
      const switched = diffCustomFeatures(features, next)
      features = next
      if (Object.keys(switched).length > 0) {
        data.features = switched
      }
      // The switch itself is written even when it turns the log off, so the gap is explained.
      if (EVENT_LOG_FEATURE_ID in switched) {
        writeLine({
          ts: new Date().toISOString(),
          seq: 0,
          proc: 'main',
          src: 'orca',
          kind: 'settings',
          event: switched[EVENT_LOG_FEATURE_ID] ? 'event-log-on' : 'event-log-off'
        })
      }
    }
    logEvent('settings', 'changed', data)
  })
}
