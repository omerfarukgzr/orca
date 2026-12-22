// Terminal stream lines for the event log. The same calls run on both ends of a paired connection
// (`side: 'view'` shows the terminal, `side: 'host'` owns it), so the two files can be laid side by side.
// Ids, counts and timings only: never terminal output or typed text.
import { TerminalStreamOpcode } from '../../shared/terminal/stream/terminal-stream-protocol'
import { logEvent } from './custom-log'
import type { EventData } from './event-log-types'

export type StreamSide = 'view' | 'host'

/** A step still unanswered after this long gets its own `<step>-waiting` line. */
export const STREAM_STEP_WAITING_MS = 5_000
export const STREAM_HEALTH_INTERVAL_MS = 60_000

type LinkCounts = {
  sent: Record<string, number>
  received: Record<string, number>
  lastSentAt: number | null
  lastReceivedAt: number | null
}

type LinkState = LinkCounts & {
  side: StreamSide
  timer: ReturnType<typeof setInterval> | null
  changed: boolean
}

// Keyed by the connection object itself, so neither end needs a field for this.
const links = new WeakMap<object, LinkState>()

function linkState(link: object, side: StreamSide): LinkState {
  let state = links.get(link)
  if (!state) {
    state = {
      side,
      sent: {},
      received: {},
      lastSentAt: null,
      lastReceivedAt: null,
      timer: null,
      changed: false
    }
    links.set(link, state)
  }
  return state
}

function ageMs(at: number | null): number | null {
  return at === null ? null : Date.now() - at
}

function healthOf(state: LinkState): EventData {
  return {
    sent: { ...state.sent },
    received: { ...state.received },
    sinceSentMs: ageMs(state.lastSentAt),
    sinceReceivedMs: ageMs(state.lastReceivedAt)
  }
}

export function logStream(side: StreamSide, event: string, data?: EventData): void {
  logEvent('stream', event, { side, ...data })
}

export function countStreamFrame(
  link: object,
  side: StreamSide,
  direction: 'sent' | 'received',
  opcode: TerminalStreamOpcode
): void {
  const state = linkState(link, side)
  const name = TerminalStreamOpcode[opcode] ?? String(opcode)
  state[direction][name] = (state[direction][name] ?? 0) + 1
  state[direction === 'sent' ? 'lastSentAt' : 'lastReceivedAt'] = Date.now()
  state.changed = true
}

/** Frame totals of a connection, for the line that reports a stall or a close. */
export function streamHealth(link: object): EventData {
  const state = links.get(link)
  return state ? healthOf(state) : {}
}

/** One `health` line a minute while frames move; comparing both ends shows where frames get lost. */
export function startStreamHealth(link: object, side: StreamSide, describe: () => EventData): void {
  const state = linkState(link, side)
  if (state.timer) {
    return
  }
  state.timer = setInterval(() => {
    if (!state.changed) {
      return
    }
    state.changed = false
    logStream(side, 'health', { ...describe(), ...healthOf(state) })
  }, STREAM_HEALTH_INTERVAL_MS)
  if (typeof state.timer === 'object' && 'unref' in state.timer) {
    state.timer.unref()
  }
}

export function stopStreamHealth(link: object): void {
  const state = links.get(link)
  if (state?.timer) {
    clearInterval(state.timer)
    state.timer = null
  }
}

/** Logs `<step>` with its duration once finished, and `<step>-waiting` if it is still open after 5 s. */
export function startStreamStep(
  side: StreamSide,
  step: string,
  data: EventData
): (outcome: string, extra?: EventData) => void {
  const startedAt = Date.now()
  let done = false
  const timer = setTimeout(() => {
    logStream(side, `${step}-waiting`, { ...data, ms: Date.now() - startedAt })
  }, STREAM_STEP_WAITING_MS)
  if (typeof timer === 'object' && 'unref' in timer) {
    timer.unref()
  }
  return (outcome, extra) => {
    if (done) {
      return
    }
    done = true
    clearTimeout(timer)
    logStream(side, step, { ...data, outcome, ms: Date.now() - startedAt, ...extra })
  }
}
