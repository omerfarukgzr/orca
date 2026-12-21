import { beforeEach, describe, expect, it } from 'vitest'
import { installEventLogSink, resetEventLogForTests } from './custom-log'
import type { EventLine } from './event-log-types'
import { logCliRequest, resetCliLogForTests } from './cli-log'

describe('logCliRequest', () => {
  let lines: EventLine[] = []
  beforeEach(() => {
    lines = []
    // Shared workers keep module state between files; drop another file's buffered lines.
    resetEventLogForTests()
    resetCliLogForTests()
    installEventLogSink({ proc: 'main', write: (l) => lines.push(l), isEnabled: () => true })
  })

  it('writes method, caller, target and outcome, but not content', () => {
    logCliRequest(
      'browser.tabCreate',
      { callerTabId: 't1', url: 'http://localhost:5173/a', worktree: 'path:/repo', text: 'secret' },
      { ok: true },
      42,
      1000
    )
    expect(lines).toHaveLength(1)
    expect(lines[0].kind).toBe('cli')
    expect(lines[0].data).toEqual({
      method: 'browser.tabCreate',
      ms: 42,
      ok: true,
      callerTabId: 't1',
      url: 'http://localhost:5173/a',
      worktree: 'path:/repo'
    })
  })

  it('folds quick repeats from the same caller into the next line, but never folds errors', () => {
    logCliRequest('terminal.read', { terminal: 'a' }, { ok: true }, 1, 1000)
    logCliRequest('terminal.read', { terminal: 'a' }, { ok: true }, 1, 2000)
    logCliRequest('terminal.read', { terminal: 'a' }, { ok: true }, 1, 3000)
    logCliRequest('terminal.read', {}, { ok: false, error: { code: 'not_found' } }, 1, 3500)
    logCliRequest('terminal.read', { terminal: 'a' }, { ok: true }, 1, 9000)
    expect(lines.map((l) => l.data)).toEqual([
      { method: 'terminal.read', ms: 1, ok: true, terminal: 'a' },
      { method: 'terminal.read', ms: 1, ok: false, error: 'not_found' },
      { method: 'terminal.read', ms: 1, ok: true, terminal: 'a', repeats: 2 }
    ])
  })
})
