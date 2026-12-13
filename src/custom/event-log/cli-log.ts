// One `cli` line per request an agent (or you) sends Orca through the `orca` CLI's local socket: which
// command, from which terminal, on what, and how it ended. Values are ids and selectors, never content
// (no terminal text, prompts or eval code). Plain Node only: this module may land in the daemon bundle.
import { logEvent } from './custom-log'
import type { EventData } from './event-log-types'

/** Params worth a column: who asked, and what the command pointed at. */
const CALLER_KEYS = ['callerTabId', 'callerTerminalHandle', 'terminalHandle', 'from'] as const
const TARGET_KEYS = ['worktree', 'tab', 'tabId', 'page', 'terminal', 'handle', 'url', 'to'] as const
const MAX_VALUE = 120

/** The same command, caller and target repeated within this window collapses into the next line's `repeats`. */
const REPEAT_WINDOW_MS = 5_000
const recent = new Map<string, { at: number; repeats: number }>()

function pick(params: unknown, keys: readonly string[]): Record<string, string> {
  const out: Record<string, string> = {}
  if (typeof params !== 'object' || params === null) {
    return out
  }
  const record = params as Record<string, unknown>
  for (const key of keys) {
    const value = record[key]
    if (typeof value === 'string' && value.length > 0) {
      out[key] = value.slice(0, MAX_VALUE)
    } else if (typeof value === 'number' || typeof value === 'boolean') {
      out[key] = String(value)
    }
  }
  return out
}

type CliResponse = { ok: true } | { ok: false; error: { code: string } }

export function logCliRequest(
  method: string,
  params: unknown,
  response: CliResponse,
  ms: number,
  now: number = Date.now()
): void {
  const caller = pick(params, CALLER_KEYS)
  const target = pick(params, TARGET_KEYS)
  const key = `${method}|${JSON.stringify(caller)}|${JSON.stringify(target)}`
  const last = recent.get(key)
  if (response.ok && last && now - last.at < REPEAT_WINDOW_MS) {
    last.repeats += 1
    return
  }
  const repeats = last?.repeats ?? 0
  recent.set(key, { at: now, repeats: 0 })
  if (recent.size > 200) {
    recent.delete(recent.keys().next().value as string)
  }
  const data: EventData = {
    method,
    ms,
    ...(response.ok ? { ok: true } : { ok: false, error: response.error.code }),
    ...caller,
    ...target,
    ...(repeats > 0 ? { repeats } : {})
  }
  logEvent('cli', 'request', data)
}

export function resetCliLogForTests(): void {
  recent.clear()
}
