import { beforeEach, describe, expect, it, vi } from 'vitest'
import { takeUpOpenPage, withOpenPageTarget } from './open-page-route'

vi.mock('../../main/browser/guest-lifecycle/browser-tab-registration-wait', () => ({
  waitForTabRegistration: async () => {},
  waitForTabFirstLoad: async () => {}
}))

/** Pages by the worktree that holds them. */
const home: Record<string, string> = { mine: 'wt', theirs: 'side' }
const routed = new Map<string | undefined, string>()
const goto = vi.fn(async () => ({}))
const bridge = {
  getRegisteredPageWebContentsId: (page: string, worktree?: string) =>
    home[page] && (!worktree || home[page] === worktree)
      ? Object.keys(home).indexOf(page)
      : undefined,
  setActiveTab: (id: number, worktree?: string) => routed.set(worktree, Object.keys(home)[id]),
  getRoutedPageId: (worktree?: string) => routed.get(worktree) ?? null,
  goto
}
const host = {
  getAgentBrowserBridge: () => bridge,
  getRuntimeBrowserPageRegistry: () => ({ yieldSelection: () => {} }),
  resolveWorkspaceSelector: async (selector: string) => ({ id: selector.replace('id:', '') })
} as unknown as Parameters<typeof takeUpOpenPage>[0] & Parameters<typeof withOpenPageTarget>[0]

const take = (browserPageId: string, answer: 'as-is' | 'retry' = 'as-is') =>
  takeUpOpenPage(host, { browserPageId, url: 'https://a.test/', answer }, 'wt')

beforeEach(() => {
  routed.clear()
  goto.mockClear()
})

describe('an open page taken up by tab create', () => {
  it('is not navigated, unless it had failed to load', async () => {
    await take('theirs')
    expect(goto).not.toHaveBeenCalled()
    await take('theirs', 'retry')
    expect(goto).toHaveBeenCalledWith('https://a.test/', undefined, 'theirs', {
      reportEffects: false
    })
  })

  it('gets the caller’s next commands although another worktree holds it', async () => {
    await take('theirs')
    expect(await withOpenPageTarget(host, { worktree: 'id:wt' })).toEqual({ page: 'theirs' })
    expect(await withOpenPageTarget(host, { worktree: 'id:side' })).toEqual({ worktree: 'id:side' })
    const own = { worktree: 'id:wt', page: 'theirs' }
    expect(await withOpenPageTarget(host, own)).toEqual({ page: 'theirs' })
    const named = { worktree: 'id:wt', page: 'mine' }
    expect(await withOpenPageTarget(host, named)).toBe(named)
    const indexed = { worktree: 'id:wt', index: 0 }
    expect(await withOpenPageTarget(host, indexed)).toBe(indexed)
  })

  it('loses them once another tab becomes the worktree’s', async () => {
    await take('theirs')
    routed.set('wt', 'mine')
    expect(await withOpenPageTarget(host, { worktree: 'id:wt' })).toEqual({ worktree: 'id:wt' })
  })
})
