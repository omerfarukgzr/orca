// Event log: one JSON line per thing that happened, so "what just happened?" can be answered from the file alone.
// Safe for main, preload and renderer (no electron, no DOM).
import { isCustomFeatureEnabled } from '../features'
import { redactUrlsReplacer } from './redact-url'

export const EVENT_LOG_FEATURE_ID = 'event-log'
export const EVENT_LOG_BATCH_CHANNEL = 'custom:event-log:batch'
export const EVENT_LOG_REVEAL_CHANNEL = 'custom:event-log:reveal'
export const EVENT_LOG_DIR = 'custom-logs'
export const EVENT_LOG_FILE = 'events.jsonl'
export const EVENT_LOG_MAX_BYTES = 5 * 1024 * 1024
export const EVENT_LOG_MAX_FILES = 5
export const EVENT_LOG_BATCH_MS = 250
/** A tab/worktree change this soon after a click or shortcut names it as its `cause`. */
export const EVENT_LOG_CAUSE_WINDOW_MS = 1500
const MAX_LINE_CHARS = 4096

export const EVENT_KINDS = [
  'click',
  'key',
  'focus',
  'view',
  'tab',
  'worktree',
  'window',
  'settings',
  'error',
  'hook',
  'cli',
  'stream'
] as const
export type EventKind = (typeof EVENT_KINDS)[number]

export type EventProc = 'main' | 'renderer'

/** `custom:<hook>` for fork hooks, `orca` for Orca's own events. */
export type EventSource = 'orca' | `custom:${string}`

export type EventData = Record<string, unknown>

export type EventLine = {
  ts: string
  seq: number
  proc: EventProc
  win?: number
  src: EventSource
  kind: EventKind
  event: string
  data?: EventData
}

export type EventLogBridge = {
  send: (lines: EventLine[]) => void
  /** Shows events.jsonl in Finder; resolves to its path. */
  reveal: () => Promise<string>
}

export function isEventKind(value: unknown): value is EventKind {
  return typeof value === 'string' && (EVENT_KINDS as readonly string[]).includes(value)
}

/** `customFeatures.enabled['event-log']`; on unless switched off. */
export function isEventLogEnabled(settings: object | null | undefined): boolean {
  return isCustomFeatureEnabled(EVENT_LOG_FEATURE_ID, settings)
}

/** One JSONL line with a fixed key order and URL queries cut off; oversized data is replaced by a preview. */
export function formatEventLine(line: EventLine): string {
  const ordered: EventLine = {
    ts: line.ts,
    seq: line.seq,
    proc: line.proc,
    ...(line.win === undefined ? {} : { win: line.win }),
    src: line.src,
    kind: line.kind,
    event: line.event,
    ...(line.data === undefined ? {} : { data: line.data })
  }
  let text: string
  try {
    text = JSON.stringify(ordered, redactUrlsReplacer)
  } catch {
    text = JSON.stringify({ ...ordered, data: { unserializable: true } })
  }
  if (text.length > MAX_LINE_CHARS) {
    const preview = JSON.stringify(ordered.data ?? null, redactUrlsReplacer).slice(0, 500)
    text = JSON.stringify({ ...ordered, data: { truncated: true, preview } })
  }
  return `${text}\n`
}

/** Accepts a renderer line only if it has the standard shape; never trusts proc or win from it. */
export function sanitizeRendererLine(raw: unknown, win: number | undefined): EventLine | null {
  if (!raw || typeof raw !== 'object') {
    return null
  }
  const r = raw as Record<string, unknown>
  if (
    typeof r.ts !== 'string' ||
    typeof r.seq !== 'number' ||
    typeof r.src !== 'string' ||
    !(r.src === 'orca' || r.src.startsWith('custom:')) ||
    !isEventKind(r.kind) ||
    typeof r.event !== 'string'
  ) {
    return null
  }
  const data = r.data && typeof r.data === 'object' ? (r.data as EventData) : undefined
  return {
    ts: r.ts,
    seq: r.seq,
    proc: 'renderer',
    win,
    src: r.src as EventSource,
    kind: r.kind,
    event: r.event.slice(0, 120),
    data
  }
}

declare global {
  // oxlint-disable-next-line typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface Window {
    orcaEventLog?: EventLogBridge
  }
}
