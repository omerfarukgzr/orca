import type { Tab, TabGroup } from '../../shared/workspace-layout/tab-groups/tab-types'
import { PINNED_GROUP_KEY } from '../../shared/sidebar-list/sections/group-keys'
import { isCustomFeatureEnabled } from '../features'

export const PROJECT_VIEW_SETTING = 'customProjectView'

const SAVED_OPEN_LINKS_SETTING = 'customProjectViewSavedOpenLinksInApp'

/** Links must open in Orca for the project's browser to get them; turning off restores the user's choice. */
export function projectViewToggleUpdates(settings: object): Record<string, unknown> {
  if (!isProjectViewEnabled(settings)) {
    return {
      [PROJECT_VIEW_SETTING]: true,
      [SAVED_OPEN_LINKS_SETTING]: Reflect.get(settings, 'openLinksInApp') === true,
      openLinksInApp: true
    }
  }
  return {
    [PROJECT_VIEW_SETTING]: false,
    openLinksInApp: Reflect.get(settings, SAVED_OPEN_LINKS_SETTING) === true
  }
}

export function isProjectViewEnabled(settings: object | null | undefined): boolean {
  return (
    settings != null &&
    Reflect.get(settings, PROJECT_VIEW_SETTING) === true &&
    isCustomFeatureEnabled('project-view', settings)
  )
}

export const isTerminalLike = (tab: Pick<Tab, 'contentType'>): boolean =>
  tab.contentType === 'terminal' || tab.contentType === 'agent-session'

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

export type SwapTarget =
  | { kind: 'activate'; tabId: string }
  | { kind: 'create-browser' }
  | { kind: 'none' }

const newest = (tabs: Tab[]): Tab | undefined =>
  tabs.reduce<Tab | undefined>(
    (best, tab) => (!best || (tab.lastFocusedAt ?? 0) > (best.lastFocusedAt ?? 0) ? tab : best),
    undefined
  )

/** ⌥Tab: browser layer → last terminal, terminal layer → last page (a new one when there is none). */
export function resolveSwapTarget(args: {
  tabs: readonly Tab[] | undefined
  /** Orca's activeTabType; a group's activeTabId can point at a browser that is not on screen. */
  frontIsBrowser: boolean
}): SwapTarget {
  const tabs = args.tabs ?? []
  if (args.frontIsBrowser) {
    const terminal = newest(tabs.filter(isTerminalLike))
    return terminal ? { kind: 'activate', tabId: terminal.id } : { kind: 'none' }
  }
  const browser = newest(tabs.filter((t) => t.contentType === 'browser'))
  return browser ? { kind: 'activate', tabId: browser.id } : { kind: 'create-browser' }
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
