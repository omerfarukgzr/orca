import { readdir, readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { runProcess } from '@orca/process-host'

/** Typing asks once per letter; the answer changes only when Claude starts another conversation. */
const KEEP_MS = 30_000

const located = new Map<string, { at: number; sessionId: Promise<string | null> }>()

/**
 * The conversation of the Claude running in a pane. Orca forgets it over a restart until the next message, but
 * Claude keeps `~/.claude/sessions/<pid>.json` and its process still carries the pane's ORCA_PANE_KEY.
 */
export function locateSession(paneKey: string): Promise<string | null> {
  const kept = located.get(paneKey)
  if (kept && Date.now() - kept.at < KEEP_MS) {
    return kept.sessionId
  }
  const sessionId = findSession(paneKey)
  located.set(paneKey, { at: Date.now(), sessionId })
  return sessionId
}

async function findSession(paneKey: string): Promise<string | null> {
  if (process.platform === 'win32') {
    return null
  }
  const folder = join(homedir(), '.claude/sessions')
  const files = await readdir(folder).catch(() => [])
  const pids = files.flatMap((name) => /^(\d+)\.json$/.exec(name)?.[1] ?? [])
  if (pids.length === 0) {
    return null
  }
  // ps exits 1 when one of the pids is gone, and still prints the others.
  const { stdout } = await runProcess({
    program: '/bin/ps',
    args: ['eww', '-o', 'pid=,command=', '-p', pids.join(',')]
  })
  const inPane = stdout
    .split('\n')
    .filter((row) => row.includes(` ORCA_PANE_KEY=${paneKey}`))
    .flatMap((row) => /^\s*(\d+)/.exec(row)?.[1] ?? [])
  const sessions = await Promise.all(inPane.map((pid) => readSession(join(folder, `${pid}.json`))))
  // A Claude started from this one's own commands carries the same key; the pane's own came first.
  return (
    sessions
      .filter((session) => session !== null)
      .sort((one, other) => one.startedAt - other.startedAt)[0]?.sessionId ?? null
  )
}

async function readSession(file: string): Promise<{ sessionId: string; startedAt: number } | null> {
  const raw: unknown = JSON.parse(await readFile(file, 'utf8').catch(() => 'null'))
  const { sessionId, startedAt }: { sessionId?: unknown; startedAt?: unknown } = Object(raw)
  return typeof sessionId === 'string' && typeof startedAt === 'number'
    ? { sessionId, startedAt }
    : null
}
