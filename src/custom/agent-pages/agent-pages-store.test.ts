import { describe, expect, it, beforeEach } from 'vitest'
import {
  getAgentPages,
  keepAgentPage,
  recordAgentPage,
  takeFinishedAgentPage
} from './agent-pages-store'

type State = Parameters<typeof recordAgentPage>[0]

const create = (callerTabId: string, more = {}) => ({ url: 'https://a.test', callerTabId, ...more })

function state(enabled = true): State {
  return {
    agentStatusByPaneKey: new Map([
      ['claude-1:leaf', { agentType: 'claude' }],
      ['claude-2:leaf', { agentType: 'claude' }]
    ]),
    browserTabsByWorktree: { wt: [{ id: 'p1' }, { id: 'p2' }, { id: 'mine' }], other: [] },
    browserPagesByWorkspace: { p1: [{ id: 'p1-page' }], p2: [{ id: 'p2-page' }] },
    settings: { customFeatures: { enabled: { 'agent-pages': enabled } } }
  } as unknown as State
}

beforeEach(() => {
  // Recording drops pages whose tab is gone: with no tabs open, that is all of them.
  recordAgentPage({ ...state(), browserTabsByWorktree: {} } as State, create('claude-1'), 'gone')
  recordAgentPage(state(), create('claude-1'), 'p1')
})

describe('agent pages', () => {
  it('files a page under its agent', () => {
    expect(getAgentPages()).toEqual({
      p1: { callerTabId: 'claude-1', agent: 'claude', profile: '' }
    })
    recordAgentPage(state(), create('plain-terminal'), 'p2')
    expect(getAgentPages().p2).toBeUndefined()
  })

  it('keeps a page the agent closes, and lets the agent go on in it once', () => {
    expect(takeFinishedAgentPage(state(), create('claude-1'), 'wt')).toBeNull()
    expect(keepAgentPage(state(), 'claude-1', 'p1-page')).toBe(true)
    expect(takeFinishedAgentPage(state(), create('claude-2'), 'wt')).toBeNull()
    expect(takeFinishedAgentPage(state(), create('claude-1'), 'other')).toBeNull()
    expect(takeFinishedAgentPage(state(), create('claude-1', { activate: true }), 'wt')).toBeNull()
    expect(
      takeFinishedAgentPage(state(), create('claude-1', { sessionProfileId: 'iş' }), 'wt')
    ).toBeNull()
    expect(takeFinishedAgentPage(state(), create('claude-1'), 'wt')).toBe('p1-page')
    expect(takeFinishedAgentPage(state(), create('claude-1'), 'wt')).toBeNull()
  })

  it('closes as before: the user’s page, a close without an agent, the switch off', () => {
    expect(keepAgentPage(state(), 'claude-1', 'mine')).toBe(false)
    expect(keepAgentPage(state(), undefined, 'p1-page')).toBe(false)
    expect(keepAgentPage(state(false), 'claude-1', 'p1-page')).toBe(false)
  })
})
