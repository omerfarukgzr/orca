import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { AppState } from '@/store/types'
import { markPagesSeen, recordAgentPage, shareAgentPage } from './agent-pages-store'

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
vi.mock('@/store/slices/tabs/closing/pinned-tab-close-guard', () => ({
  isUnifiedTabPinned: (_state: unknown, _worktreeId: string, tabId: string) => tabId === 'pinned'
}))
vi.mock('@/store/slices/browser/annotations/browser-page-annotation', () => ({
  hasUnsentBrowserNotes: (_state: unknown, tabId: string) => tabId === 'noted'
}))

const PAGES = ['left', 'seen', 'pinned', 'noted', 'shared']
const closeBrowserTab = vi.fn()
const closedPages = (): string[] => closeBrowserTab.mock.calls.map(([id]) => String(id))
const terminals = (...ids: string[]): object => ({ wt: ids.map((id) => ({ id })) })

function show(patch: Record<string, unknown>): void {
  const prev = fake.state
  fake.state = { ...prev, ...patch }
  fake.listener(fake.state, prev)
}

beforeEach(async () => {
  vi.useFakeTimers()
  closeBrowserTab.mockClear()
  fake.state = {
    settings: {},
    agentStatusByPaneKey: new Map([['a:leaf', { agentType: 'claude' }]]),
    tabsByWorktree: terminals('a', 'b'),
    closedTerminalTabTombstonesByTabId: {},
    unifiedTabsByWorktree: {},
    browserTabsByWorktree: { wt: PAGES.map((id) => ({ id })) },
    browserPagesByWorkspace: {},
    closeBrowserTab
  }
  await import('./close-left-pages')
  const state = fake.state as unknown as AppState
  PAGES.forEach((id) => recordAgentPage(state, 'a', id))
  markPagesSeen(state, ['seen'])
  shareAgentPage('b', 'shared')
})

afterEach(() => {
  vi.useRealTimers()
})

it('closes only the pages nobody looked at, without a pin, a note or another agent', () => {
  show({ tabsByWorktree: terminals('b') })
  vi.advanceTimersByTime(3_000)
  expect(closedPages()).toEqual(['left'])
  expect(closeBrowserTab).toHaveBeenCalledWith('left', { reason: 'cleanup' })
})

it('closes a shared page with the last agent that had it', () => {
  show({ tabsByWorktree: terminals('a') })
  vi.advanceTimersByTime(3_000)
  expect(closedPages()).toEqual([])
  show({ tabsByWorktree: terminals() })
  vi.advanceTimersByTime(3_000)
  expect(closedPages()).toEqual(['left', 'shared'])
})

it('closes nothing when the terminal comes back, or went on in another tab', () => {
  show({ tabsByWorktree: terminals('b') })
  show({ tabsByWorktree: terminals('a', 'b') })
  vi.advanceTimersByTime(3_000)
  show({
    tabsByWorktree: terminals('b'),
    closedTerminalTabTombstonesByTabId: { a: { reason: 'cleanup' } }
  })
  vi.advanceTimersByTime(3_000)
  expect(closedPages()).toEqual([])
})
