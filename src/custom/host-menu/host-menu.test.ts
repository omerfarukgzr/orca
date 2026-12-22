// The host's sidebar and a paired Orca looking at that host draw the same rows.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AppState } from '../../renderer/src/store/types'
import type { RuntimeMobileSessionTabsResult } from '../../shared/remote-runtime/session-graph/runtime-session-contracts'
import type { Tab } from '../../shared/workspace-layout/tab-groups/tab-types'
import { toWebTerminalSurfaceTabId } from '../../shared/workspace-layout/terminal-surface-id'
import { getHandoffLinks } from '../handoff-links/handoff-links-live'
import { handoffTree } from '../project-view/project-view-model'
import { dropWindowMenu, setWindowMenu, withHostMenu } from './host-rows'
import { hostPageNamesPatch } from './page-names'
import { recordPublishedMenu, subscribePublishedMenus } from './published-menus'
import { localRowFacts, rowFacts } from './row-facts'
import type { HostMenu } from './types'

vi.mock('@/lib/workspace/ownership/resolved-worktree-execution-host', () => ({
  getResolvedExecutionHostIdForWorktree: (_state: unknown, id: string) =>
    id === 'local-wt' ? 'local' : id === 'ssh-wt' ? 'ssh:box' : 'runtime:imac'
}))
const sources = vi.hoisted(() => ({
  links: {} as Record<string, string>,
  pages: {} as Record<string, { callerTabId: string; agent: 'claude'; profile: string }>
}))
vi.mock('../agent-pages/agent-pages-store', () => ({
  getAgentPages: () => sources.pages,
  isAgentPagesEnabled: () => true
}))

const LATER = Date.now() + 60_000
const tab = (entityId: string, over: Partial<Tab> = {}): Tab =>
  ({ id: entityId, entityId, contentType: 'terminal', createdAt: LATER, ...over }) as Tab
const store = (unread: string[] = []): AppState =>
  ({
    settings: {},
    unreadTerminalTabs: Object.fromEntries(unread.map((id) => [id, 'bell']))
  }) as unknown as AppState

const row = (t: Tab): object =>
  t.contentType === 'browser'
    ? {
        type: 'browser',
        id: t.id,
        title: `${t.entityId} title`,
        browserWorkspaceId: t.entityId,
        browserPageId: `page-${t.entityId}`,
        faviconUrl: 'icon'
      }
    : t.contentType === 'agent-session'
      ? { type: 'agent-session', id: `chat:${t.entityId}`, sessionId: t.entityId }
      : { type: 'terminal', id: `${t.entityId}::l`, parentTabId: t.entityId, leafId: 'l' }

/** What the viewing Orca's own tab record is for a host tab: its ids, nothing of the host's looks. */
const viewed = (t: Tab): Tab => {
  const id = t.contentType === 'terminal' ? toWebTerminalSurfaceTabId(t.entityId) : t.entityId
  return { ...t, id, entityId: id, lastFocusedAt: undefined }
}

function menuOf(tabs: Tab[], state: AppState): HostMenu {
  return Object.fromEntries(
    tabs.map((t) => {
      const facts = localRowFacts(state, t)
      const opener = sources.links[t.entityId]
      return [t.entityId, opener ? { ...facts, openerTabId: opener } : facts]
    })
  )
}

/** Host window → host main → wire → viewer. */
function publish(tabs: Tab[], state: AppState, worktree = 'wt'): void {
  setWindowMenu(1, menuOf(tabs, state))
  const frame = { worktree, tabs: tabs.map(row) } as unknown as RuntimeMobileSessionTabsResult
  recordPublishedMenu('imac', worktree, JSON.parse(JSON.stringify(withHostMenu(frame))).tabs)
}

beforeEach(() => {
  sources.links = {}
  sources.pages = {}
  recordPublishedMenu('imac', 'wt', [])
})

const HOST_TABS = [
  tab('opener', { lastFocusedAt: 5 }),
  tab('child', { customLabel: 'Faz 1 · devir' }),
  tab('seen-child', { customLabel: 'Faz 2 · devir', lastFocusedAt: 5 }),
  tab('rang', { lastFocusedAt: 5 }),
  tab('chat', { contentType: 'agent-session' }),
  tab('agent-page', { contentType: 'browser' }),
  tab('seen-page', { contentType: 'browser', lastFocusedAt: 5 })
]

describe('a paired Orca looking at this host', () => {
  it('draws every row as the host draws it', () => {
    sources.links = { child: 'opener', 'seen-child': 'opener' }
    sources.pages = { 'agent-page': { callerTabId: 'opener', agent: 'claude', profile: '' } }
    const state = store(['rang'])
    publish(HOST_TABS, state)
    for (const t of HOST_TABS) {
      const own = rowFacts(state, 'local-wt', t)
      const paired = rowFacts(store(), 'wt', viewed(t))
      expect({ tab: t.entityId, ...paired, openerTabId: undefined }).toEqual({
        tab: t.entityId,
        ...own,
        openerTabId: undefined
      })
    }
    expect(rowFacts(store(), 'wt', viewed(HOST_TABS[5]!)).agent).toBe('claude')
    const names = (rows: ReturnType<typeof handoffTree>): string[] =>
      rows.map(
        (r) => `${r.depth}${r.last ? '└' : ''}${r.tab.entityId.replace('web-terminal-', '')}`
      )
    const terminals = HOST_TABS.filter((t) => t.contentType === 'terminal')
    const drawn = names(handoffTree(terminals.map(viewed), getHandoffLinks()))
    expect(drawn).toEqual(names(handoffTree(terminals, sources.links)))
    expect(drawn).toEqual(['0opener', '1child', '1└seen-child', '0rang'])
  })

  it('settles a waiting row once it is looked at there, until it waits again', () => {
    const rang = tab('rang', { lastFocusedAt: 5 })
    publish([rang], store(['rang']))
    expect(rowFacts(store(), 'wt', viewed(rang)).waiting).toBe(true)
    const looked = { ...viewed(rang), lastFocusedAt: LATER }
    expect(rowFacts(store(), 'wt', looked).waiting).toBe(false)
    expect(rowFacts(store([looked.entityId]), 'wt', looked).waiting).toBe(true)
  })

  it('claims nothing for a row whose host has not published yet', () => {
    const page = tab('early', { contentType: 'browser' })
    expect(rowFacts(store(), 'wt', page).waiting).toBe(false)
    expect(rowFacts(store(), 'local-wt', page).waiting).toBe(true)
  })

  it('keeps this machine’s and its SSH rows its own, even under a tab id the host uses too', () => {
    const page = tab('copied', { contentType: 'browser', lastFocusedAt: 5 })
    publish([{ ...page, lastFocusedAt: undefined }], store())
    expect(rowFacts(store(), 'wt', viewed(page)).waiting).toBe(true)
    expect(rowFacts(store(), 'local-wt', page).waiting).toBe(false)
    expect(rowFacts(store(), 'ssh-wt', page).waiting).toBe(false)
  })

  it('follows changes and wakes readers only for them', () => {
    const child = tab('child', { lastFocusedAt: 5 })
    const listener = vi.fn()
    sources.links = { child: 'opener' }
    publish([child], store())
    const stop = subscribePublishedMenus(listener)
    publish([child], store())
    expect(listener).not.toHaveBeenCalled()
    sources.links = {}
    publish([child], store())
    expect(listener).toHaveBeenCalledTimes(1)
    expect(getHandoffLinks()).toEqual({})
    stop()
  })

  it('names pages a frame draws nameless, and leaves other hosts’ pages alone', () => {
    publish([HOST_TABS[6]!], store())
    const state = {
      browserPagesByWorkspace: {
        'seen-page': [{ id: 'page-seen-page', title: '', faviconUrl: null }]
      },
      browserTabsByWorktree: {
        wt: [{ id: 'seen-page', activePageId: 'page-seen-page', title: '', faviconUrl: null }]
      }
    } as unknown as Parameters<typeof hostPageNamesPatch>[0]
    const patch = hostPageNamesPatch(state, 'imac', ['wt'])
    expect(patch?.browserTabsByWorktree?.wt?.[0]).toMatchObject({
      title: 'seen-page title',
      faviconUrl: 'icon'
    })
    expect(hostPageNamesPatch({ ...state, ...patch }, 'imac', ['wt'])).toBeNull()
    expect(hostPageNamesPatch(state, 'other', ['wt'])).toBeNull()
  })
})

describe('host windows', () => {
  it('reports only the changed tabs and settles a row any window has shown', () => {
    setWindowMenu(1, { a: { waitingSince: 9, unopened: true }, b: {} })
    expect(setWindowMenu(1, { a: { waitingSince: 9, unopened: true }, b: {} }).size).toBe(0)
    expect(setWindowMenu(2, { a: {} })).toEqual(new Set(['a']))
    expect(dropWindowMenu(2)).toEqual(new Set(['a']))
    expect(dropWindowMenu(1).size).toBe(0)
  })
})
