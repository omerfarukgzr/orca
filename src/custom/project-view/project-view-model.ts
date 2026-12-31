import type { Tab, TabGroup } from '../../shared/workspace-layout/tab-groups/tab-types'
import { PINNED_GROUP_KEY } from '../../shared/sidebar-list/sections/group-keys'
import { isCustomFeatureEnabled } from '../features'

export const PROJECT_VIEW_SETTING = 'customProjectView'

const SAVED_OPEN_LINKS_SETTING = 'customProjectViewSavedOpenLinksInApp'
const SAVED_THREAD_LIST_SETTING = 'customProjectViewSavedUnifiedSidebar'

/** The view draws in Orca's workspace list. New profiles start on the thread list instead, which stands aside
 *  while the view runs and comes back after. */
function threadListUpdates(settings: object, running: boolean): Record<string, unknown> {
  if (running) {
    return Reflect.get(settings, 'experimentalUnifiedSidebar') === true
      ? { experimentalUnifiedSidebar: false, [SAVED_THREAD_LIST_SETTING]: true }
      : {}
  }
  return Reflect.get(settings, SAVED_THREAD_LIST_SETTING) === true
    ? { experimentalUnifiedSidebar: true, [SAVED_THREAD_LIST_SETTING]: false }
    : {}
}

/** Links must open in Orca for the project's browser to get them; turning off restores the user's choice. */
export function projectViewToggleUpdates(settings: object): Record<string, unknown> {
  if (!isProjectViewEnabled(settings)) {
    return {
      [PROJECT_VIEW_SETTING]: true,
      [SAVED_OPEN_LINKS_SETTING]: Reflect.get(settings, 'openLinksInApp') === true,
      openLinksInApp: true,
      ...threadListUpdates(settings, true)
    }
  }
  return {
    ...threadListUpdates(settings, false),
    [PROJECT_VIEW_SETTING]: false,
    openLinksInApp: Reflect.get(settings, SAVED_OPEN_LINKS_SETTING) === true
  }
}

/** "Hepsini kapat" stops the project view but keeps its switch: links and the thread list go back to the user's
 *  choice while it is on. */
export function projectViewLinkUpdates(
  settings: object,
  running: boolean
): Record<string, unknown> {
  return running
    ? {
        [SAVED_OPEN_LINKS_SETTING]: Reflect.get(settings, 'openLinksInApp') === true,
        openLinksInApp: true,
        ...threadListUpdates(settings, true)
      }
    : {
        openLinksInApp: Reflect.get(settings, SAVED_OPEN_LINKS_SETTING) === true,
        ...threadListUpdates(settings, false)
      }
}

export function isProjectViewEnabled(settings: object | null | undefined): boolean {
  return (
    settings != null &&
    Reflect.get(settings, PROJECT_VIEW_SETTING) === true &&
    isCustomFeatureEnabled('project-view', settings)
  )
}

export const isBrowser = (tab: Pick<Tab, 'contentType'>): boolean => tab.contentType === 'browser'

export const isTerminalLike = (tab: Pick<Tab, 'contentType'>): boolean =>
  tab.contentType === 'terminal' || tab.contentType === 'agent-session'

/** A page is on screen in a project that also has terminals: its pages are the lit part, the rest takes the shade. */
export function pagesInFront(
  state: {
    activeWorktreeId: string | null
    activeTabType: string
    unifiedTabsByWorktree: Readonly<Record<string, readonly Tab[] | undefined>>
  },
  ids: readonly string[]
): boolean {
  return (
    state.activeTabType === 'browser' &&
    state.activeWorktreeId !== null &&
    ids.includes(state.activeWorktreeId) &&
    ids.some((id) => (state.unifiedTabsByWorktree[id] ?? []).some(isTerminalLike))
  )
}

/** Tabs in tab-bar order (groups in order, tabs by each group's tabOrder). */
export function orderedTabs(
  tabs: readonly Tab[] | undefined,
  groups: readonly TabGroup[] | undefined,
  keep: (tab: Tab) => boolean
): Tab[] {
  const list = (tabs ?? []).filter(keep)
  const rank = new Map<string, number>()
  let i = 0
  for (const group of groups ?? []) {
    for (const id of group.tabOrder) {
      rank.set(id, i++)
    }
  }
  return list.sort(
    (a, b) =>
      (rank.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b.id) ?? Number.MAX_SAFE_INTEGER)
  )
}

export type HandoffRow = { tab: Tab; depth: number; last: boolean }

/** Followed handoffs sit right under the tab that opened them, one step in per level; a handoff whose
 * opener is not in this list (closed, other project) stays a plain row where it was. */
export function handoffTree(
  tabs: readonly Tab[],
  links: Readonly<Record<string, string>>
): HandoffRow[] {
  const byKey = new Map<string, Tab>()
  for (const tab of tabs) {
    byKey.set(tab.entityId, tab)
    byKey.set(tab.id, tab)
  }
  const parentOf = (tab: Tab): Tab | undefined => {
    const parent = byKey.get(links[tab.entityId] ?? links[tab.id] ?? '')
    return parent && parent !== tab ? parent : undefined
  }
  const children = new Map<Tab, Tab[]>()
  const roots: Tab[] = []
  for (const tab of tabs) {
    const parent = parentOf(tab)
    if (parent) {
      children.set(parent, [...(children.get(parent) ?? []), tab])
    } else {
      roots.push(tab)
    }
  }
  const rows: HandoffRow[] = []
  const seen = new Set<Tab>()
  const walk = (tab: Tab, depth: number, last: boolean): void => {
    if (seen.has(tab)) {
      return
    }
    seen.add(tab)
    rows.push({ tab, depth, last })
    const kids = children.get(tab) ?? []
    kids.forEach((kid, i) => walk(kid, depth + 1, i === kids.length - 1))
  }
  for (const tab of roots) {
    walk(tab, 0, false)
  }
  // A link cycle has no root: show those tabs flat rather than dropping them.
  for (const tab of tabs) {
    if (!seen.has(tab)) {
      walk(tab, 0, false)
    }
  }
  return rows
}

export type SwapTarget =
  | { kind: 'activate'; worktreeId: string; tabId: string }
  | { kind: 'create-browser' }
  | { kind: 'none' }

type OpenTab = { worktreeId: string; tab: Tab }

/** The tab the user saw last. Orca also stamps `lastFocusedAt` on tabs that never came on screen, so it
 *  only decides while none of these was seen in this run. */
export function lastSeen(open: readonly OpenTab[], recent: readonly string[]): OpenTab | undefined {
  const byId = new Map(open.map((entry) => [entry.tab.id, entry]))
  const seen = recent.findLast((id) => byId.has(id))
  return seen !== undefined
    ? byId.get(seen)
    : open.reduce<OpenTab | undefined>(
        (best, entry) =>
          !best || (entry.tab.lastFocusedAt ?? 0) > (best.tab.lastFocusedAt ?? 0) ? entry : best,
        undefined
      )
}

/** ⌥Tab: browser layer → last terminal, terminal layer → last page (a new one when there is none). */
export function resolveSwapTarget(args: {
  /** Every open tab of the project. */
  open: readonly OpenTab[]
  recent: { pages: readonly string[]; terminals: readonly string[] }
  /** Orca's activeTabType; a group's activeTabId can point at a browser that is not on screen. */
  frontIsBrowser: boolean
}): SwapTarget {
  const { open, recent, frontIsBrowser } = args
  const target = frontIsBrowser
    ? lastSeen(
        open.filter(({ tab }) => isTerminalLike(tab)),
        recent.terminals
      )
    : lastSeen(
        open.filter(({ tab }) => isBrowser(tab)),
        recent.pages
      )
  if (target) {
    return { kind: 'activate', worktreeId: target.worktreeId, tabId: target.tab.id }
  }
  return { kind: frontIsBrowser ? 'none' : 'create-browser' }
}

export function isSwapChord(e: {
  key: string
  altKey: boolean
  metaKey: boolean
  ctrlKey: boolean
  shiftKey: boolean
}): boolean {
  return e.key === 'Tab' && e.altKey && !e.metaKey && !e.ctrlKey && !e.shiftKey
}

type ListRow = { type: string; key?: string; repo?: { id: string } }

/** Orca's repo-grouped rows with each project's workspaces folded into one card row. Pinned and
 *  imported-worktree notices are worktree views, so they go; headers, hosts and pending stay. */
export function foldProjectRows<R extends ListRow>(
  rows: readonly R[],
  cards: WeakMap<object, string>
): R[] {
  const out: R[] = []
  let repoId: string | null = null
  let carded = false
  let skipping = false
  for (const row of rows) {
    if (row.type === 'header') {
      skipping = row.key === PINNED_GROUP_KEY
      repoId = row.repo?.id ?? null
      carded = false
      if (!skipping) {
        out.push(row)
      }
      continue
    }
    if (row.type === 'host-header') {
      skipping = false
      repoId = null
      out.push(row)
      continue
    }
    if (
      skipping ||
      row.type === 'imported-worktrees-card' ||
      row.type === 'new-external-worktrees-inbox'
    ) {
      continue
    }
    if ((row.type === 'item' || row.type === 'folder-workspace') && repoId) {
      if (!carded) {
        cards.set(row, repoId)
        out.push(row)
        carded = true
      }
      continue
    }
    out.push(row)
  }
  return out
}

/** Terminals and pages are separate layers: the strip shows only the front one's tabs. */
export function layerTabItems<T extends { type: string }>(items: T[], browserFront: boolean): T[] {
  const filtered = items.filter((item) => (item.type === 'browser') === browserFront)
  return filtered.length === items.length ? items : filtered
}
