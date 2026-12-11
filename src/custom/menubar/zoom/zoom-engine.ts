import { runProcess } from '@orca/process-host'
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { app } from 'electron'
import { ITermConnection, ITermError } from './iterm-client'
import {
  FONT_KEY,
  SIZES,
  TARGET_COMMANDS,
  planZoom,
  stepSize,
  validSize,
  type ZoomSession
} from './zoom-rule'

// Port of Cave's ZoomEngine: while on, iTerm sessions running Claude/agy get the chosen size on their own
// profile copy; old fonts live in custom-zoom.json so turning it off restores them even after a restart.

const SCAN_MS = 3000

type ZoomFile = { active: boolean; size: number; old: Record<string, string> }

export type ZoomView = {
  size: number
  canUp: boolean
  canDown: boolean
  busy: boolean
  problem: string | null
}

function stateFile(): string {
  return join(app.getPath('userData'), 'custom-zoom.json')
}

function readJson(file: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'))
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? Object.fromEntries(Object.entries(parsed))
      : null
  } catch {
    return null
  }
}

function load(): ZoomFile {
  const parsed = readJson(stateFile())
  const rawOld = parsed?.old
  const old: Record<string, string> = {}
  if (rawOld && typeof rawOld === 'object') {
    for (const [id, font] of Object.entries(rawOld)) {
      if (typeof font === 'string') {
        old[id] = font
      }
    }
  }
  return { active: parsed?.active === true, size: validSize(parsed?.size), old }
}

function save(state: ZoomFile): void {
  try {
    const file = stateFile()
    writeFileSync(`${file}.tmp`, JSON.stringify(state, null, 2))
    renameSync(`${file}.tmp`, file)
  } catch (error) {
    console.warn('[custom-zoom] could not save state', error)
  }
}

type Processes = { targetTTYs: Set<string>; itermRunning: boolean }

async function scanProcesses(): Promise<Processes> {
  const result: Processes = { targetTTYs: new Set(), itermRunning: false }
  const ps = await runProcess({
    program: '/bin/ps',
    args: ['-axo', 'tty=,comm='],
    timeoutMs: 5000
  }).catch(() => null)
  if (!ps || ps.code !== 0) {
    return result
  }
  for (const line of ps.stdout.split('\n')) {
    const match = /^\s*(\S+)\s+(.+)$/.exec(line)
    if (!match) {
      continue
    }
    const [, tty, comm] = match
    if (comm.includes('/iTerm.app/Contents/MacOS/iTerm2')) {
      result.itermRunning = true
    }
    if (tty !== '??' && TARGET_COMMANDS.has(basename(comm.trim()))) {
      result.targetTTYs.add(tty)
    }
  }
  return result
}

function describe(error: unknown, processes: Processes): string {
  if (error instanceof ITermError) {
    switch (error.kind) {
      case 'not-running':
        return 'iTerm açık değil'
      case 'socket-missing':
        return processes.itermRunning
          ? 'iTerm Python API kapalı: iTerm › Settings › General › Magic › Enable Python API'
          : 'iTerm açık değil'
      case 'auth':
        return 'iTerm izin vermedi: Sistem Ayarları › Gizlilik › Otomasyon › Orca › iTerm'
      case 'connect':
      case 'server':
      case 'session-gone':
      case 'timeout':
        break
    }
  }
  return 'iTerm’e ulaşılamadı'
}

export function createZoomEngine(onChange: () => void): {
  view: () => ZoomView | null
  step: (delta: 1 | -1) => void
  start: () => void
  stop: () => void
} {
  let state = load()
  let running = false
  let busy = false
  let again = false
  let problem: string | null = null
  let appliedSize: number | null = null
  let covered = new Set<string>()
  let timer: ReturnType<typeof setInterval> | null = null

  const pass = async (): Promise<void> => {
    const processes = await scanProcesses()
    if (!state.active && Object.keys(state.old).length === 0) {
      problem = null
      return
    }
    let connection: ITermConnection | null = null
    try {
      connection = await ITermConnection.open()
      const iterm = connection
      const ids = await iterm.listSessionIds()
      const live = new Set(ids)
      if (!state.active) {
        await Promise.all(
          Object.entries(state.old)
            .filter(([id]) => live.has(id))
            .map(([id, font]) => iterm.setProfileProperty(id, FONT_KEY, font).catch(() => {}))
        )
        state = { ...state, old: {} }
        save(state)
        covered = new Set()
        problem = null
        return
      }
      const ttys = await Promise.all(ids.map((id) => iterm.tty(id).catch(() => null)))
      const targetIds = ids.filter((_, i) => {
        const tty = ttys[i]
        return tty !== null && processes.targetTTYs.has(tty)
      })
      const fonts = await Promise.all(
        targetIds.map((id) => iterm.profileProperty(id, FONT_KEY).catch(() => null))
      )
      const targets: ZoomSession[] = targetIds.map((id, i) => ({
        id,
        tty: ttys[ids.indexOf(id)] ?? '',
        font: fonts[i]
      }))
      const size = state.size
      const plan = planZoom(size, appliedSize, state.old, live, targets)
      // Old fonts are saved before writing so a crash halfway still restores them.
      state = { ...state, old: plan.old }
      save(state)
      await Promise.all(
        plan.changes.map((c) => iterm.setProfileProperty(c.session, FONT_KEY, c.font))
      )
      appliedSize = size
      covered = processes.targetTTYs
      problem = null
    } catch (error) {
      if (!state.active && !processes.itermRunning) {
        // iTerm is closed: its sessions are gone, nothing is left to restore.
        state = { ...state, old: {} }
        save(state)
      }
      problem = describe(error, processes)
      console.warn('[custom-zoom] pass failed', error)
    } finally {
      connection?.close()
    }
  }

  const request = (): void => {
    if (busy) {
      again = true
      return
    }
    busy = true
    onChange()
    void pass().finally(() => {
      busy = false
      if (again) {
        again = false
        request()
        return
      }
      onChange()
    })
  }

  const scan = async (): Promise<void> => {
    if (!running || !state.active || busy) {
      return
    }
    const { targetTTYs } = await scanProcesses()
    if ([...targetTTYs].some((tty) => !covered.has(tty))) {
      request()
    } else {
      covered = targetTTYs
    }
  }

  return {
    view: () =>
      running
        ? {
            size: state.size,
            canUp: stepSize(state.size, 1) !== state.size,
            canDown: stepSize(state.size, -1) !== state.size,
            busy,
            problem
          }
        : null,
    step: (delta) => {
      const size = stepSize(state.size, delta)
      if (size === state.size || !SIZES.includes(size)) {
        return
      }
      state = { ...state, size }
      save(state)
      onChange()
      request()
    },
    start: () => {
      if (running) {
        return
      }
      running = true
      state = { ...state, active: true }
      save(state)
      request()
      timer = setInterval(() => void scan(), SCAN_MS)
    },
    stop: () => {
      if (!running) {
        return
      }
      running = false
      if (timer) {
        clearInterval(timer)
        timer = null
      }
      state = { ...state, active: false }
      save(state)
      covered = new Set()
      appliedSize = null
      request()
    }
  }
}
