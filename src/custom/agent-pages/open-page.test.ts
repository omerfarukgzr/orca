import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AppState } from '@/store/types'
import type { BrowserTabCreateRequest } from '../../shared/browser/workspaces/browser-tab-create-request'
import { takeOpenPage } from './open-page'

const fake = vi.hoisted(() => ({
  recent: [] as string[],
  openProjectTab: vi.fn(),
  activate: vi.fn(),
  log: vi.fn()
}))
vi.mock('@/store/index', () => ({ useAppStore: { getState: () => ({}) } }))
vi.mock('../event-log/custom-log', () => ({ customLog: fake.log }))
vi.mock('../project-view/project-view-actions', () => ({ openProjectTab: fake.openProjectTab }))
vi.mock('@/lib/browser/workspace/browser-workspace-tab-activation', () => ({
  activateBrowserWorkspaceTab: fake.activate
}))
vi.mock('@/store/slices/browser/profiles/browser-new-tab-profile', () => ({
  resolveNewBrowserTabProfile: () => ({ sessionProfileId: null })
}))
vi.mock('../project-view/visit-navigation', () => ({
  recentVisits: () => ({ pages: fake.recent, terminals: [] })
}))

const MAIN = 'a::/a'
const SIDE = 'a::/a-side'
const OTHER = 'b::/b'
const FOLDER = 'folder:f1'
const URL_A = 'https://a.test/x'

type Page = {
  id: string
  worktreeId: string
  url: string
  focused?: number
  profile?: string
  streamed?: true
  failed?: true
}

function state(pages: Page[], more: { enabled?: boolean; rows?: object[] } = {}): AppState {
  const by = <T>(make: (page: Page) => T): Record<string, T[]> => {
    const out: Record<string, T[]> = {}
    for (const page of pages) {
      ;(out[page.worktreeId] ??= []).push(make(page))
    }
    return out
  }
  const row = (id: string): object => ({
    id,
    repoId: id.split('::')[0],
    hostId: 'local',
    isMainWorktree: id !== SIDE,
    isArchived: false,
    isPinned: false
  })
  return {
    settings: { customFeatures: { enabled: { 'agent-pages': more.enabled ?? true } } },
    repos: ['a', 'b'].map((id) => ({ id, path: `/${id}`, executionHostId: 'local' })),
    worktreesByRepo: { a: more.rows ?? [row(MAIN), row(SIDE)], b: [row(OTHER)] },
    folderWorkspaces: [],
    projectGroups: [],
    activeWorkspaceExecutionHostId: null,
    activeWorktreeId: MAIN,
    unifiedTabsByWorktree: by((page) => ({
      id: page.id,
      entityId: page.id,
      contentType: 'browser',
      worktreeId: page.worktreeId,
      lastFocusedAt: page.focused
    })),
    browserTabsByWorktree: by((page) => ({
      id: page.id,
      sessionProfileId: page.profile,
      activePageId: `${page.id}-page`
    })),
    browserPagesByWorkspace: Object.fromEntries(
      pages.map((page) => [
        page.id,
        [
          {
            id: `${page.id}-page`,
            url: page.url,
            browserRuntimeEnvironmentId: page.streamed ? 'imac' : null,
            loadError: page.failed ? { code: -102 } : null
          }
        ]
      ])
    )
  } as unknown as AppState
}

const ask = (more: Partial<BrowserTabCreateRequest> = {}): BrowserTabCreateRequest => ({
  requestId: 'r',
  url: URL_A,
  callerTabId: 'claude-1',
  ...more
})

beforeEach(() => {
  fake.recent = []
  vi.clearAllMocks()
})

describe('takeOpenPage', () => {
  it('answers the open page, whoever opened it, in any worktree of the project', () => {
    const open = takeOpenPage(
      state([{ id: 'p1', worktreeId: SIDE, url: `${URL_A}/` }]),
      ask(),
      MAIN
    )
    expect(open).toMatchObject({ worktreeId: SIDE, pageId: 'p1-page', failed: false })
    expect(fake.openProjectTab).not.toHaveBeenCalled()
    expect(fake.log).toHaveBeenCalledWith(
      'agent-pages',
      'open page reused',
      expect.objectContaining({ callerTabId: 'claude-1', tabId: 'p1' })
    )
  })

  it('stays in the project: not another repo’s page, and a folder workspace is its own', () => {
    const elsewhere = state([{ id: 'p1', worktreeId: OTHER, url: URL_A }])
    expect(takeOpenPage(elsewhere, ask(), MAIN)).toBeNull()
    const both = state([
      { id: 'p1', worktreeId: MAIN, url: URL_A },
      { id: 'p2', worktreeId: FOLDER, url: URL_A }
    ])
    expect(takeOpenPage(both, ask(), FOLDER)?.pageId).toBe('p2-page')
  })

  it('stays on the caller’s host', () => {
    const rows = [
      { id: MAIN, repoId: 'a', hostId: 'local', isMainWorktree: true },
      {
        id: SIDE,
        repoId: 'a',
        hostId: 'runtime:env-1',
        runtimeOwnerEnvironmentId: 'env-1',
        isMainWorktree: false
      }
    ]
    const open = state([{ id: 'p1', worktreeId: SIDE, url: URL_A }], { rows })
    open.repos = [
      ...open.repos,
      { ...open.repos[0], executionHostId: 'runtime:env-1' }
    ] as AppState['repos']
    expect(takeOpenPage(open, ask(), MAIN)).toBeNull()
  })

  it('opens a new one for another address or profile, or a page another Orca streams', () => {
    const page = { id: 'p1', worktreeId: MAIN, url: URL_A }
    expect(takeOpenPage(state([page]), ask({ url: `${URL_A}#/two` }), MAIN)).toBeNull()
    expect(takeOpenPage(state([page]), ask({ sessionProfileId: 'work' }), MAIN)).toBeNull()
    expect(takeOpenPage(state([{ ...page, profile: 'work' }]), ask(), MAIN)).toBeNull()
    expect(takeOpenPage(state([{ ...page, streamed: true }]), ask(), MAIN)).toBeNull()
  })

  it('finds a redirected page until it goes elsewhere', () => {
    const landedUrls = { 'p1-page': 'https://a.test/login' }
    const at = (url: string) => state([{ id: 'p1', worktreeId: MAIN, url }])
    expect(takeOpenPage(at('https://a.test/login'), ask({ landedUrls }), MAIN)).not.toBeNull()
    expect(takeOpenPage(at('https://a.test/home'), ask({ landedUrls }), MAIN)).toBeNull()
  })

  it('picks the one the user looked at last', () => {
    const pages = [
      { id: 'p1', worktreeId: MAIN, url: URL_A, focused: 1 },
      { id: 'p2', worktreeId: SIDE, url: URL_A, focused: 9 }
    ]
    expect(takeOpenPage(state(pages), ask(), MAIN)?.pageId).toBe('p2-page')
    fake.recent = ['p2', 'p1']
    expect(takeOpenPage(state(pages), ask(), MAIN)?.pageId).toBe('p1-page')
  })

  it('says when the page had failed to load', () => {
    const open = state([{ id: 'p1', worktreeId: MAIN, url: URL_A, failed: true }])
    expect(takeOpenPage(open, ask(), MAIN)?.failed).toBe(true)
  })

  it('brings the page forward for --focus', () => {
    takeOpenPage(state([{ id: 'p1', worktreeId: SIDE, url: URL_A }]), ask({ activate: true }), MAIN)
    expect(fake.openProjectTab).toHaveBeenCalledWith(SIDE, 'p1', undefined)
  })

  it('leaves the rest to Orca: split, a named page or tab, no terminal, the switch off', () => {
    const open = state([{ id: 'p1', worktreeId: MAIN, url: URL_A }])
    expect(takeOpenPage(open, ask({ split: 'right' }), MAIN)).toBeNull()
    expect(takeOpenPage(open, ask({ browserPageId: 'x' }), MAIN)).toBeNull()
    expect(takeOpenPage(open, ask({ browserTabId: 'x' }), MAIN)).toBeNull()
    expect(takeOpenPage(open, ask({ callerTabId: undefined }), MAIN)).toBeNull()
    const off = state([{ id: 'p1', worktreeId: MAIN, url: URL_A }], { enabled: false })
    expect(takeOpenPage(off, ask(), MAIN)).toBeNull()
  })
})
