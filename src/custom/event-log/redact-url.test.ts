import { describe, expect, it } from 'vitest'
import { formatEventLine } from './event-log-types'
import { stripUrlQueries } from './redact-url'
import { diffLayout, type LayoutSnapshot } from './renderer/layout-diff'

describe('stripUrlQueries', () => {
  it('cuts the query and hash off URLs and URL-like titles', () => {
    expect(stripUrlQueries('https://example.com/cb?code=abc&state=x')).toBe(
      'https://example.com/cb'
    )
    expect(stripUrlQueries('https://app.test/#access_token=secret')).toBe('https://app.test/')
    expect(stripUrlQueries('http://localhost:3000?token=t')).toBe('http://localhost:3000')
    expect(stripUrlQueries('localhost:5173/login?code=1')).toBe('localhost:5173/login')
    expect(stripUrlQueries('github.com/org/repo/pull/1#discussion')).toBe(
      'github.com/org/repo/pull/1'
    )
    expect(stripUrlQueries('Login · https://idp.test/auth?ticket=z done')).toBe(
      'Login · https://idp.test/auth done'
    )
  })

  it('leaves ordinary titles alone', () => {
    expect(stripUrlQueries('What is this? #1 tip')).toBe('What is this? #1 tip')
    expect(stripUrlQueries('claude: fix bug')).toBe('claude: fix bug')
  })
})

describe('event log lines', () => {
  it('never write a browser tab URL title with its query', () => {
    const browserTab = {
      id: 'b',
      groupId: 'g1',
      worktreeId: 'wt1',
      contentType: 'browser',
      label: 'https://idp.test/callback?code=SECRET#state=S2',
      customLabel: null
    }
    const before: LayoutSnapshot = {
      activeWorktreeId: 'wt1',
      activeView: 'terminal',
      unifiedTabsByWorktree: { wt1: [] },
      groupsByWorktree: { wt1: [{ id: 'g1', activeTabId: null }] },
      activeGroupIdByWorktree: { wt1: 'g1' }
    }
    const after = { ...before, unifiedTabsByWorktree: { wt1: [browserTab] } }
    const [opened] = diffLayout(before, after)
    const text = formatEventLine({
      ts: 't',
      seq: 1,
      proc: 'renderer',
      src: 'orca',
      kind: opened.kind,
      event: opened.event,
      data: opened.data
    })
    expect(text).toContain('"title":"https://idp.test/callback"')
    expect(text).not.toContain('SECRET')
    expect(text).not.toContain('S2')
  })

  it('cuts queries in the oversized preview too', () => {
    const text = formatEventLine({
      ts: 't',
      seq: 1,
      proc: 'main',
      src: 'orca',
      kind: 'tab',
      event: 'big',
      data: { url: 'https://x.test/a?token=SECRET', pad: 'p'.repeat(5000) }
    })
    expect(text).toContain('truncated')
    expect(text).not.toContain('SECRET')
  })
})
