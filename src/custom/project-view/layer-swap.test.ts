import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AppState } from '@/store/types'
import type { Tab } from '../../shared/workspace-layout/tab-groups/tab-types'

type Listener = (state: AppState, prev: AppState) => void
const fake = vi.hoisted(() => ({
  state: {} as AppState,
  listeners: new Set<Listener>(),
  /** Activation waits on an IPC before the tab is shown; a test can hold it open. */
  wake: Promise.resolve() as Promise<void>,
  activatedHosts: [] as unknown[],
  log: vi.fn()
}))

const set = (patch: Partial<AppState>): void => {
  const prev = fake.state
  fake.state = { ...prev, ...patch }
  fake.listeners.forEach((listener) => listener(fake.state, prev))
}

vi.mock('@/store/index', () => ({
  useAppStore: {
    getState: () => fake.state,
    subscribe: (listener: Listener) => {
      fake.listeners.add(listener)
      return () => fake.listeners.delete(listener)
    }
  }
}))
vi.mock('@/lib/workspace/activation/sidebar-worktree-activation', () => ({
  activateWorktreeFromSidebar: async (worktreeId: string, hostId?: unknown) => {
    fake.activatedHosts.push(hostId)
    const group = fake.state.groupsByWorktree[worktreeId][0]
    const shown = fake.state.unifiedTabsByWorktree[worktreeId].find(
      (tab) => tab.id === group.activeTabId
    )
    // Orca first shows its own pick there, and stamps it as focused.
    set({
      activeWorktreeId: worktreeId,
      activeTabType: shown?.contentType === 'browser' ? 'browser' : 'terminal',
      unifiedTabsByWorktree: {
        ...fake.state.unifiedTabsByWorktree,
        [worktreeId]: fake.state.unifiedTabsByWorktree[worktreeId].map((tab) =>
          tab === shown ? { ...tab, lastFocusedAt: Date.now() } : tab
        )
      }
    })
    await fake.wake
  }
}))
vi.mock('@/lib/workspace/tabs/workspace-tab-commands', () => ({
  dispatchWorkspaceTabCommand: vi.fn()
}))
vi.mock('@/components/terminal-pane/input/focus/focus-terminal-tab-surface', () => ({
  focusTerminalTabSurface: vi.fn()
}))
vi.mock('@/lib/agent-session/structured-agent-session-tab-activation', () => ({
  activateStructuredAgentSessionTab: vi.fn()
}))
vi.mock('@/app-shell/chrome/titlebar-worktree-history-controls', () => ({
  canNavigateWorktreeHistory: () => true
}))
vi.mock('@/lib/overlay-interaction/visible-overlay', () => ({ isModalBackdropShown: () => false }))
vi.mock('@/lib/workspace/creation/worktree-creation-surface', () => ({
  selectWorktreeCreationSurfaceShown: () => false
}))
vi.mock('@/components/browser-pane/host-guest/metadata/browser-guest-metadata-cache', () => ({
  issueBrowserGuestNavigation: vi.fn()
}))
vi.mock('@/components/browser-pane/host-guest/webview-registry', () => ({
  webviewRegistry: new Map()
}))
vi.mock('../event-log/custom-log', () => ({ customLog: fake.log }))

const MAIN = 'a::/a'
const SIDE = 'a::/a-side'
const PINNED = 'a::/a-pinned'
const OTHER = 'b::/b'
const FOLDER = 'folder:f1'

const tab = (id: string, worktreeId: string, lastFocusedAt?: number): Tab => ({
  id,
  entityId: id,
  groupId: `g-${worktreeId}`,
  worktreeId,
  contentType: id.startsWith('p') ? 'browser' : 'terminal',
  label: id,
  customLabel: null,
  color: null,
  sortOrder: 0,
  createdAt: 0,
  ...(lastFocusedAt === undefined ? {} : { lastFocusedAt })
})

const row = (id: string, extra: object = {}): object => ({
  id,
  repoId: id.split('::')[0],
  hostId: 'local',
  isMainWorktree: id === MAIN || id === OTHER,
  isArchived: false,
  isPinned: id === PINNED,
  ...extra
})

const createPage = vi.fn(async () => {})

function open(tabs: Tab[], front: string, rows = [MAIN, SIDE, PINNED, OTHER].map((id) => row(id))) {
  const byWorktree: Record<string, Tab[]> = {}
  for (const item of tabs) {
    ;(byWorktree[item.worktreeId] ??= []).push(item)
  }
  const frontTab = tabs.find((item) => item.id === front)!
  const worktreesByRepo: Record<string, object[]> = {}
  for (const item of rows) {
    ;(worktreesByRepo[Reflect.get(item, 'repoId') as string] ??= []).push(item)
  }
  fake.state = {
    settings: { customProjectView: true },
    repos: ['a', 'b'].map((id) => ({ id, path: `/${id}`, executionHostId: 'local' })),
    worktreesByRepo,
    folderWorkspaces: [],
    projectGroups: [],
    activeWorkspaceExecutionHostId: null,
    activeWorktreeId: frontTab.worktreeId,
    activeTabType: frontTab.contentType,
    unifiedTabsByWorktree: byWorktree,
    groupsByWorktree: Object.fromEntries(
      Object.entries(byWorktree).map(([id, list]) => [
        id,
        [
          {
            id: `g-${id}`,
            worktreeId: id,
            activeTabId: id === frontTab.worktreeId ? front : list[0].id,
            tabOrder: list.map((item) => item.id)
          }
        ]
      ])
    ),
    activeGroupIdByWorktree: Object.fromEntries(
      Object.keys(byWorktree).map((id) => [id, `g-${id}`])
    ),
    terminalLayoutsByTabId: {},
    focusGroup: () => {},
    activateTab: (tabId: string) => {
      const owner = Object.values(fake.state.unifiedTabsByWorktree)
        .flat()
        .find((item) => item.id === tabId)!.worktreeId
      const { groupsByWorktree, unifiedTabsByWorktree } = fake.state
      set({
        groupsByWorktree: {
          ...groupsByWorktree,
          [owner]: groupsByWorktree[owner].map((group) => ({ ...group, activeTabId: tabId }))
        },
        unifiedTabsByWorktree: {
          ...unifiedTabsByWorktree,
          [owner]: unifiedTabsByWorktree[owner].map((item) =>
            item.id === tabId ? { ...item, lastFocusedAt: Date.now() } : item
          )
        }
      })
    },
    setActiveTab: () => {},
    setActiveBrowserTab: () => {},
    setActiveTabType: (type: AppState['activeTabType'], worktreeId: string) => {
      if (fake.state.activeWorktreeId === worktreeId) {
        set({ activeTabType: type })
      }
    },
    openNewBrowserTabInActiveWorkspace: createPage
  } as unknown as AppState
}

const edit = (worktreeId: string, change: (tabs: Tab[]) => Tab[]): void =>
  set({
    unifiedTabsByWorktree: {
      ...fake.state.unifiedTabsByWorktree,
      [worktreeId]: change(fake.state.unifiedTabsByWorktree[worktreeId] ?? [])
    }
  })
const close = (worktreeId: string, tabId: string): void =>
  edit(worktreeId, (tabs) => tabs.filter((item) => item.id !== tabId))

const front = (): string | null => {
  const { activeWorktreeId: id, activeTabType, groupsByWorktree } = fake.state
  const activeTabId = id && groupsByWorktree[id][0].activeTabId
  return activeTabId && activeTabId.startsWith('p') === (activeTabType === 'browser')
    ? activeTabId
    : null
}

const settle = (): Promise<unknown> => vi.advanceTimersByTimeAsync(300)
const flush = (): Promise<unknown> => vi.advanceTimersByTimeAsync(0)

async function start() {
  vi.resetModules()
  fake.listeners.clear()
  const visits = await import('./visit-navigation')
  const { swapBrowserAndTerminal } = await import('./layer-swap')
  const { openProjectTab } = await import('./project-view-actions')
  visits.installProjectViewVisits()
  await settle()
  return {
    press: swapBrowserAndTerminal,
    swap: async () => {
      swapBrowserAndTerminal()
      await settle()
      return front()
    },
    look: async (worktreeId: string, tabId: string) => {
      await openProjectTab(worktreeId, tabId)
      await settle()
    }
  }
}

beforeEach(() => {
  vi.useFakeTimers({ now: 1_000_000 })
  vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() })
  fake.wake = Promise.resolve()
  fake.activatedHosts = []
  fake.log.mockClear()
  createPage.mockClear()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('⌥Tab', () => {
  it('goes between the page and the last terminal of the project, whichever worktree holds them', async () => {
    open([tab('t1', MAIN, 9), tab('p1', MAIN, 8), tab('t2', SIDE), tab('p2', PINNED)], 't1')
    const { look, swap } = await start()
    await look(SIDE, 't2')
    await look(PINNED, 'p2')
    expect(await swap()).toBe('t2')
    expect(await swap()).toBe('p2')
    expect(await swap()).toBe('t2')
  })

  it('never brings another project’s tab', async () => {
    open([tab('t1', MAIN), tab('p1', SIDE), tab('t2', OTHER), tab('p2', OTHER)], 't2')
    const { look, swap } = await start()
    await look(OTHER, 'p2')
    await look(SIDE, 'p1')
    await look(OTHER, 't2')
    expect(await swap()).toBe('p2')
    await look(MAIN, 't1')
    expect(await swap()).toBe('p1')
  })

  it('takes a folder workspace as a project of its own', async () => {
    open([tab('t1', FOLDER), tab('p1', MAIN, 9)], 't1')
    const { swap } = await start()
    await swap()
    expect(createPage).toHaveBeenCalledWith(`g-${FOLDER}`)
  })

  it('keeps the page the user looked at over one an agent opened behind', async () => {
    open([tab('t1', MAIN), tab('p1', MAIN)], 'p1')
    const { look, swap } = await start()
    await look(MAIN, 't1')
    // Newer, and stamped as focused although it was never on screen.
    edit(SIDE, () => [tab('p-agent', SIDE, Date.now() + 5000)])
    edit(MAIN, (tabs) => [...tabs, tab('p-agent2', MAIN, Date.now() + 5000)])
    expect(await swap()).toBe('p1')
  })

  it('falls back to the page seen before a closed one', async () => {
    open([tab('t1', MAIN), tab('p1', SIDE), tab('p2', MAIN), tab('p3', MAIN, 9)], 'p3')
    const { look, swap } = await start()
    await look(SIDE, 'p1')
    await look(MAIN, 'p2')
    await look(MAIN, 't1')
    close(MAIN, 'p2')
    expect(await swap()).toBe('p1')
  })

  it('falls back to the terminal seen before a closed one', async () => {
    open([tab('t1', SIDE), tab('t2', MAIN), tab('t3', MAIN, 9), tab('p1', MAIN)], 't3')
    const { look, swap } = await start()
    await look(SIDE, 't1')
    await look(MAIN, 't2')
    await look(MAIN, 'p1')
    close(MAIN, 't2')
    expect(await swap()).toBe('t1')
  })

  it('goes by the saved focus time before anything was looked at in this run', async () => {
    open([tab('t1', MAIN, 1), tab('p1', MAIN, 2), tab('p2', SIDE, 5)], 't1')
    const { swap } = await start()
    expect(await swap()).toBe('p2')
  })

  it('opens a page only when the project has none, and does nothing without a terminal', async () => {
    open([tab('t1', MAIN), tab('p1', SIDE)], 't1')
    const first = await start()
    expect(await first.swap()).toBe('p1')
    expect(createPage).not.toHaveBeenCalled()

    open([tab('p1', MAIN), tab('t2', OTHER)], 'p1')
    const second = await start()
    expect(await second.swap()).toBe('p1')
    expect(createPage).not.toHaveBeenCalled()
  })

  it('opens one page for two quick presses', async () => {
    open([tab('t1', MAIN)], 't1')
    const { press } = await start()
    press()
    press()
    await settle()
    expect(createPage).toHaveBeenCalledTimes(1)
  })

  it('returns to a page that was in front for a moment only', async () => {
    open([tab('t1', MAIN), tab('p1', MAIN, 1), tab('p2', MAIN)], 'p1')
    const { look, press } = await start()
    await look(MAIN, 't1')
    fake.state.activateTab('p2')
    fake.state.setActiveTabType('browser', MAIN)
    press()
    expect(front()).toBe('t1')
    press()
    expect(front()).toBe('p2')
  })

  it('stays right when pressed again before the other worktree has shown its tab', async () => {
    // The side worktree comes up on a page of its own first.
    open([tab('p1', MAIN), tab('p-side', SIDE), tab('t1', SIDE), tab('t2', SIDE)], 'p1')
    const { look, press } = await start()
    await look(SIDE, 't1')
    await look(MAIN, 'p1')
    fake.state.groupsByWorktree[SIDE][0].activeTabId = 'p-side'
    let wake = (): void => {}
    fake.wake = new Promise((resolve) => (wake = resolve))
    press()
    press()
    wake()
    await flush()
    expect(front()).toBe('p1')
    press()
    await flush()
    expect(front()).toBe('t1')
  })

  it('stays on the front worktree’s host when two hosts have the project', async () => {
    const remote = 'runtime:env-1'
    const rows = [
      row(MAIN),
      row(SIDE, { hostId: remote, runtimeOwnerEnvironmentId: 'env-1' }),
      row(PINNED)
    ]
    open([tab('t1', MAIN), tab('p1', SIDE, 9), tab('p2', PINNED, 1)], 't1', rows)
    fake.state.repos = [
      ...fake.state.repos,
      { ...fake.state.repos[0], executionHostId: remote }
    ] as AppState['repos']
    const { swap } = await start()
    expect(await swap()).toBe('p2')
  })

  it('tells apart the tabs of two hosts that share a worktree id', async () => {
    const remote = 'runtime:env-1'
    const rows = [
      row(MAIN),
      row(SIDE),
      row(SIDE, { hostId: remote, runtimeOwnerEnvironmentId: 'env-1' })
    ]
    const here = { ...tab('p1', SIDE, 1), executionHostId: 'local' as const }
    const there = { ...tab('p2', SIDE, 9), executionHostId: remote as Tab['executionHostId'] }
    open([tab('t1', MAIN), here, there], 't1', rows)
    fake.state.repos = [
      ...fake.state.repos,
      { ...fake.state.repos[0], executionHostId: remote }
    ] as AppState['repos']
    const { swap } = await start()
    expect(await swap()).toBe('p1')
    expect(fake.activatedHosts).toEqual(['local'])
  })

  it('logs each press', async () => {
    open([tab('t1', MAIN), tab('p1', SIDE)], 't1')
    const { swap } = await start()
    await swap()
    expect(fake.log).toHaveBeenCalledWith('project-view', 'swap', {
      kind: 'activate',
      from: 't1',
      tabId: 'p1',
      worktreeId: SIDE
    })
  })
})
