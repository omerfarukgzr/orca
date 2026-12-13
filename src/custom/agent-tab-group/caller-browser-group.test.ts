import { describe, expect, it } from 'vitest'
import { callerBrowserPlacement } from './caller-browser-group'

const tab = (id: string, groupId: string, entityId = id) => ({ id, entityId, groupId })

function state(enabled = true) {
  return {
    unifiedTabsByWorktree: {
      'wt-agent': [tab('term-agent', 'g-agent', 'pty-1'), tab('browser-old', 'g-browser')],
      'wt-genel': [tab('term-genel', 'g-genel')]
    },
    groupsByWorktree: {
      'wt-agent': [{ id: 'g-agent' }, { id: 'g-browser' }],
      'wt-genel': [{ id: 'g-genel' }]
    },
    settings: { customFeatures: { enabled: { 'agent-tab-in-caller-group': enabled } } }
  } as unknown as Parameters<typeof callerBrowserPlacement>[0]
}

describe('callerBrowserPlacement', () => {
  it('puts the tab in the calling terminal’s workspace and group', () => {
    expect(callerBrowserPlacement(state(), 'term-agent', undefined)).toEqual({
      worktreeId: 'wt-agent',
      groupId: 'g-agent'
    })
  })

  it('finds the caller by its entity id too', () => {
    expect(callerBrowserPlacement(state(), 'pty-1', 'wt-agent').groupId).toBe('g-agent')
  })

  it('leaves placement alone when another workspace was asked for', () => {
    expect(callerBrowserPlacement(state(), 'term-agent', 'wt-genel')).toEqual({})
  })

  it('leaves placement alone for an unknown tab, no tab, or the switch off', () => {
    expect(callerBrowserPlacement(state(), 'gone', undefined)).toEqual({})
    expect(callerBrowserPlacement(state(), undefined, undefined)).toEqual({})
    expect(callerBrowserPlacement(state(false), 'term-agent', undefined)).toEqual({})
  })

  it('keeps the workspace but drops a group that no longer exists', () => {
    const s = state()
    s.groupsByWorktree['wt-agent'] = [{ id: 'g-browser' }] as never
    expect(callerBrowserPlacement(s, 'term-agent', undefined)).toEqual({ worktreeId: 'wt-agent' })
  })
})
