import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getAgentPages, keepAgentPage, markPagesSeen, recordAgentPage } from './agent-pages-store'

let clock = 0
const log = vi.hoisted(() => vi.fn())
vi.mock('../event-log/custom-log', () => ({ customLog: log }))

type State = Parameters<typeof recordAgentPage>[0]

function state(more: { enabled?: boolean; focused?: string } = {}): State {
  return {
    agentStatusByPaneKey: new Map([
      ['claude-1:leaf', { agentType: 'claude' }],
      ['claude-2:leaf', { agentType: 'claude' }]
    ]),
    browserTabsByWorktree: { wt: [{ id: 'p1' }, { id: 'p2' }, { id: 'mine' }], other: [] },
    browserPagesByWorkspace: { p1: [{ id: 'p1-page' }], p2: [{ id: 'p2-page' }] },
    unifiedTabsByWorktree: {
      wt: ['p1', 'p2', 'mine'].map((id) => ({
        id: `tab-${id}`,
        entityId: id,
        ...(id === more.focused ? { lastFocusedAt: 5 } : {})
      }))
    },
    settings: { customFeatures: { enabled: { 'agent-pages': more.enabled ?? true } } }
  } as unknown as State
}

beforeEach(() => {
  vi.useFakeTimers({ now: (clock += 600_000) })
  // Recording drops pages whose tab is long gone: with no tabs open, that is all of them.
  recordAgentPage({ ...state(), browserTabsByWorktree: {} } as State, 'claude-1', 'gone')
  vi.advanceTimersByTime(60_000)
  recordAgentPage(state(), 'claude-1', 'p1')
  log.mockClear()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('agent pages', () => {
  it('keeps the filing of pages opened at once, before their tabs reach the store', () => {
    const none = { ...state(), browserTabsByWorktree: {} } as State
    recordAgentPage(none, 'claude-1', 'p2')
    recordAgentPage(none, 'claude-1', 'last')
    expect(keepAgentPage(state(), 'claude-1', 'p1')).toBe(false)
    expect(keepAgentPage(state(), 'claude-1', 'p2')).toBe(false)
  })

  it('drops the filing of a page closed long ago', () => {
    vi.advanceTimersByTime(60_000)
    recordAgentPage({ ...state(), browserTabsByWorktree: {} } as State, 'claude-1', 'p2')
    expect(Object.keys(getAgentPages())).toEqual(['p2'])
  })

  it('files a page under its agent, not under a plain terminal', () => {
    expect(getAgentPages()).toEqual({
      p1: { callerTabId: 'claude-1', agent: 'claude', unseen: true }
    })
    recordAgentPage(state(), 'plain-terminal', 'p2')
    expect(getAgentPages().p2).toBeUndefined()
  })

  it('lets the agent close a page the user never looked at', () => {
    expect(keepAgentPage(state(), 'claude-1', 'p1-page')).toBe(false)
    expect(log).toHaveBeenCalledWith('agent-pages', 'unseen page closed', {
      callerTabId: 'claude-1',
      tabId: 'p1'
    })
  })

  it('keeps a page once it was on screen, whichever id names it', () => {
    markPagesSeen(state(), ['p1-page'])
    expect(keepAgentPage(state(), 'claude-1', 'p1-page')).toBe(true)
    expect(keepAgentPage(state(), 'claude-2', 'p1')).toBe(true)
    expect(log).toHaveBeenCalledWith('agent-pages', 'page kept open', {
      callerTabId: 'claude-1',
      tabId: 'p1'
    })
  })

  it('marks only the page that was shown', () => {
    recordAgentPage(state(), 'claude-2', 'p2')
    markPagesSeen(state(), ['p1'])
    expect(keepAgentPage(state(), 'claude-2', 'p2')).toBe(false)
  })

  it('counts a page as seen when unsure: Orca stamped it focused, or nobody filed it', () => {
    expect(keepAgentPage(state({ focused: 'p1' }), 'claude-1', 'p1')).toBe(true)
    expect(keepAgentPage(state(), 'claude-1', 'mine')).toBe(true)
  })

  it('closes as before: the user’s own command, a close without a terminal, the switch off', () => {
    markPagesSeen(state(), ['p1'])
    expect(keepAgentPage(state(), 'plain-terminal', 'mine')).toBe(false)
    expect(keepAgentPage(state(), undefined, 'p1-page')).toBe(false)
    expect(keepAgentPage(state({ enabled: false }), 'claude-1', 'p1-page')).toBe(false)
  })
})
