import { expect, it, vi } from 'vitest'
import type { AppState } from '@/store/types'
import { setRemoteViewersForBrowserPage } from '@/runtime/browser/ownership/browser-remote-viewer-store'
import { getAgentPages, recordAgentPage } from './agent-pages-store'

const fake = vi.hoisted(() => {
  vi.stubGlobal('window', globalThis)
  return {
    state: {} as Record<string, unknown>,
    listener: (_state: unknown, _prev: unknown): void => {}
  }
})
vi.mock('@/store/index', () => ({
  useAppStore: {
    getState: () => fake.state,
    subscribe: (listener: typeof fake.listener) => {
      fake.listener = listener
      return () => {}
    }
  }
}))

const show = (patch: Record<string, unknown>): void => {
  const prev = fake.state
  fake.state = { ...prev, ...patch }
  fake.listener(fake.state, prev)
}
const group = (id: string, activeTabId: string): object => ({ id, activeTabId })
const unseen = (): string[] =>
  Object.entries(getAgentPages()).flatMap(([id, page]) => (page.unseen ? [id] : []))

it('marks a page seen only once it is on a screen', async () => {
  fake.state = {
    settings: {},
    agentStatusByPaneKey: new Map([['claude:leaf', { agentType: 'claude' }]]),
    activeWorktreeId: 'other',
    activeTabType: 'terminal',
    activeGroupIdByWorktree: { wt: 'g1' },
    groupsByWorktree: { wt: [group('g1', 'tab-a')] },
    unifiedTabsByWorktree: {
      wt: ['a', 'b', 'c'].map((id) => ({ id: `tab-${id}`, entityId: id, contentType: 'browser' }))
    },
    browserTabsByWorktree: { wt: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] },
    browserPagesByWorkspace: { c: [{ id: 'c-page' }] }
  }
  await import('./watch-seen-pages')
  for (const id of ['a', 'b', 'c']) {
    recordAgentPage(fake.state as unknown as AppState, 'claude', id)
  }
  expect(unseen()).toEqual(['a', 'b', 'c'])

  // A terminal is in front although the group points at the page.
  show({ activeWorktreeId: 'wt' })
  expect(unseen()).toEqual(['a', 'b', 'c'])
  show({ activeTabType: 'browser' })
  expect(unseen()).toEqual(['b', 'c'])
  // Beside a terminal, in the other half of a split.
  show({
    activeTabType: 'terminal',
    groupsByWorktree: { wt: [group('g1', 'tab-a'), group('g2', 'tab-b')] }
  })
  expect(unseen()).toEqual(['c'])
  // A paired Orca looks at it.
  setRemoteViewersForBrowserPage('c-page', true)
  expect(unseen()).toEqual([])
})
