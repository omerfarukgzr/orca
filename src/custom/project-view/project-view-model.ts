import type { Tab, TabGroup } from '../../shared/workspace-layout/tab-groups/tab-types'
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

type RepoLike = { id: string; displayName: string; badgeColor?: string }
type WorktreeLike = {
  id: string
  repoId: string
  displayName: string
  isMainWorktree: boolean
  isArchived?: boolean
}

export type ProjectEntry = {
  repoId: string
  name: string
  color: string | undefined
  mainWorktreeId: string | null
  sideWorktrees: { id: string; name: string }[]
}

export function buildProjectEntries(
  repos: readonly RepoLike[],
  worktreesByRepo: Readonly<Record<string, readonly WorktreeLike[] | undefined>>
): ProjectEntry[] {
  return repos.map((repo) => {
    const worktrees = (worktreesByRepo[repo.id] ?? []).filter((w) => !w.isArchived)
    // Folder projects have a single non-git workspace; treat it as the main one.
    const main = worktrees.find((w) => w.isMainWorktree) ?? worktrees[0] ?? null
    return {
      repoId: repo.id,
      name: repo.displayName,
      color: repo.badgeColor,
      mainWorktreeId: main?.id ?? null,
      sideWorktrees: worktrees
        .filter((w) => w !== main)
        .map((w) => ({ id: w.id, name: w.displayName }))
    }
  })
}

const isTerminalLike = (tab: Tab): boolean =>
  tab.contentType === 'terminal' || tab.contentType === 'agent-session'

/** Terminal tabs in tab-bar order (groups in order, tabs by each group's tabOrder). */
export function orderedTerminalTabs(
  tabs: readonly Tab[] | undefined,
  groups: readonly TabGroup[] | undefined
): Tab[] {
  const list = (tabs ?? []).filter(isTerminalLike)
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

/** ⌥Tab: browser → last terminal, anything else → the project's browser (created when missing). */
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
