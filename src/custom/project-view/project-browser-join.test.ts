import { describe, expect, it } from 'vitest'
import { joinProjectBrowserForAgent, joinProjectBrowserTab } from './project-browser-join'

/** A store with one project whose browser already holds page "old". */
function makeStore(projectView: boolean) {
  const pages: Record<string, string[]> = { ws: ['old'] }
  const state = {
    settings: { customProjectView: projectView },
    browserTabsByWorktree: { wt: [{ id: 'ws', activePageId: 'old' }] },
    unifiedTabsByWorktree: {
      wt: [{ id: 'u-ws', entityId: 'ws', groupId: 'g', contentType: 'browser' }]
    },
    createBrowserPage: (workspaceId: string, _url: string, opts?: { activate?: boolean }) => {
      const id = `new-${pages[workspaceId].length}`
      pages[workspaceId].push(id)
      if (opts?.activate !== false) {
        state.browserTabsByWorktree.wt[0].activePageId = id
      }
      return { id }
    },
    focusGroup: () => {},
    activateTab: () => {},
    setActiveBrowserTab: () => {},
    setActiveTabType: () => {}
  }
  return { state, pages }
}

const agentDeps = () => {
  const replies: { requestId: string; browserPageId: string }[] = []
  const leases: string[] = []
  return {
    replies,
    leases,
    deps: {
      layoutOwnerIsMain: false,
      acquireLease: (_wt: string, id: string) => leases.push(id),
      reply: (r: { requestId: string; browserPageId: string }) => replies.push(r)
    }
  }
}

describe('project view off: Orca behaves exactly as before', () => {
  it('leaves both the link path and the agent path to Orca and adds no page', () => {
    const { state, pages } = makeStore(false)
    expect(joinProjectBrowserTab(() => state, 'wt', 'https://a.test', {})).toBeNull()
    const agent = agentDeps()
    expect(
      joinProjectBrowserForAgent(state, 'wt', { requestId: 'r', url: 'https://a.test' }, agent.deps)
    ).toBe(false)
    expect(pages.ws).toEqual(['old'])
    expect(agent.replies).toEqual([])
  })
})

describe('project view on', () => {
  it('gives the agent the id of the page it opened, not the browser’s first page', () => {
    const { state, pages } = makeStore(true)
    const agent = agentDeps()
    const joined = joinProjectBrowserForAgent(
      state,
      'wt',
      { requestId: 'r', url: 'https://a.test' },
      agent.deps
    )
    expect(joined).toBe(true)
    expect(pages.ws).toEqual(['old', 'new-1'])
    expect(agent.replies).toEqual([{ requestId: 'r', browserPageId: 'new-1' }])
    expect(agent.leases).toEqual(['new-1'])
  })

  it('opens a link as a page of the project’s browser instead of a new tab', () => {
    const { state, pages } = makeStore(true)
    const joined = joinProjectBrowserTab(() => state, 'wt', 'https://a.test', { activate: true })
    expect(joined?.id).toBe('ws')
    expect(joined?.activePageId).toBe('new-1')
    expect(pages.ws).toEqual(['old', 'new-1'])
  })

  it('makes a link opened behind the browser’s current page, since Orca shows that page later', () => {
    const { state } = makeStore(true)
    const joined = joinProjectBrowserTab(() => state, 'wt', 'https://a.test', { activate: false })
    expect(joined?.activePageId).toBe('new-1')
  })

  it('joins a link in the same session even when Orca would split, not one with its own page or profile', () => {
    const { state } = makeStore(true)
    expect(joinProjectBrowserTab(() => state, 'wt', 'u', { split: {} })?.id).toBe('ws')
    const link = { sessionProfileId: null, sessionPartition: 'persist:orca-browser' }
    expect(joinProjectBrowserTab(() => state, 'wt', 'u', link)?.id).toBe('ws')
    expect(joinProjectBrowserTab(() => state, 'wt', 'u', { sessionProfileId: 'work' })).toBeNull()
    expect(joinProjectBrowserTab(() => state, 'wt', 'u', { browserPageId: 'p' })).toBeNull()
  })
})
