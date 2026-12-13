// The one entry point for writing events, in main and renderer alike. Each process installs its sink
// once (event-log/main.ts, event-log/renderer/install.ts); lines written before that wait in a short buffer.
import {
  EVENT_LOG_CAUSE_WINDOW_MS,
  type EventData,
  type EventKind,
  type EventLine,
  type EventProc,
  type EventSource
} from './event-log-types'

export type EventLogSink = {
  proc: EventProc
  write: (line: EventLine) => void
  isEnabled: () => boolean
}

const EARLY_BUFFER_MAX = 200

let sink: EventLogSink | null = null
let early: EventLine[] = []
let seq = 0
let lastInput: { seq: number; at: number } | null = null
let now: () => number = () => Date.now()

export function installEventLogSink(next: EventLogSink): void {
  sink = next
  const pending = early
  early = []
  for (const line of pending) {
    if (next.isEnabled()) {
      next.write({ ...line, proc: next.proc })
    }
  }
}

/** Writes one line; returns its seq, or null when the log is off. */
export function logEvent(
  kind: EventKind,
  event: string,
  data?: EventData,
  src: EventSource = 'orca'
): number | null {
  if (sink && !sink.isEnabled()) {
    return null
  }
  const line: EventLine = {
    ts: new Date(now()).toISOString(),
    seq: ++seq,
    proc: sink?.proc ?? 'renderer',
    src,
    kind,
    event,
    ...(data === undefined ? {} : { data })
  }
  if (sink) {
    sink.write(line)
  } else if (early.length < EARLY_BUFFER_MAX) {
    early.push(line)
  }
  return line.seq
}

/**
 * For fork hooks: `customLog('project-view', 'row-clicked', { worktreeId })` writes
 * `{src: 'custom:project-view', kind: 'hook', event: 'row-clicked', ...}`. Works in main and renderer.
 */
export function customLog(hook: string, event: string, data?: object): void {
  logEvent('hook', event, data as EventData | undefined, `custom:${hook}`)
}

/** Marks a click or shortcut as the likely cause of state changes that follow it. */
export function noteInputEvent(inputSeq: number | null): void {
  if (inputSeq !== null) {
    lastInput = { seq: inputSeq, at: now() }
  }
}

/** The seq of the click/shortcut that came just before, if it is recent enough to be the cause. */
export function currentCause(): number | undefined {
  if (!lastInput || now() - lastInput.at > EVENT_LOG_CAUSE_WINDOW_MS) {
    return undefined
  }
  return lastInput.seq
}

/** Tests only. */
export function resetEventLogForTests(clock?: () => number): void {
  sink = null
  early = []
  seq = 0
  lastInput = null
  now = clock ?? (() => Date.now())
}
