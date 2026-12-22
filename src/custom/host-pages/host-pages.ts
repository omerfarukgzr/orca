// What a paired Orca publishes about its own browser pages (name, icon, whether it was opened there).
// Layout frames draw those tabs with no name, so the rows here read "New Tab" and always unread.
import type { AppState } from '../../renderer/src/store/types'
import type { RuntimeMobileSessionTabsResult } from '../../shared/remote-runtime/session-graph/runtime-session-contracts'

export type HostPage = { title: string; faviconUrl: string | null | undefined; seen: boolean }
type PagesState = Pick<AppState, 'browserPagesByWorkspace' | 'browserTabsByWorktree'>

/** environment → workspace → page id. The last published rows stay through a disconnect. */
const published = new Map<string, Map<string, ReadonlyMap<string, HostPage>>>()
const listeners = new Set<() => void>()
let seenIds: ReadonlySet<string> = new Set()

export function subscribeHostSeenPages(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Page ids the user already opened on the machine that runs them. */
export const getHostSeenPages = (): ReadonlySet<string> => seenIds

export function recordHostPages(
  environmentId: string,
  worktreeId: string,
  rows: RuntimeMobileSessionTabsResult['tabs']
): void {
  const pages = new Map<string, HostPage>()
  for (const row of rows) {
    // A client-placed page runs in a desktop's own webview, which names it itself.
    if (row.type === 'browser' && row.browserPageId && row.placement?.kind !== 'client') {
      const page = {
        title: row.title.trim(),
        faviconUrl: row.faviconUrl,
        seen: row.seenOnHost === true
      }
      pages.set(row.browserPageId, page)
    }
  }
  const byWorktree = published.get(environmentId) ?? new Map()
  published.set(environmentId, byWorktree)
  byWorktree.set(worktreeId, pages)

  const next = new Set<string>()
  for (const worktrees of published.values()) {
    for (const entries of worktrees.values()) {
      for (const [id, page] of entries) {
        if (page.seen) {
          next.add(id)
        }
      }
    }
  }
  if (next.size !== seenIds.size || [...next].some((id) => !seenIds.has(id))) {
    seenIds = next
    listeners.forEach((listener) => listener())
  }
}

/** The page and tab records that need the published name or icon; null when all have them. */
export function hostPageNamesPatch(
  state: PagesState,
  environmentId: string,
  worktreeIds: Iterable<string>
): Partial<PagesState> | null {
  const pagesPatch: AppState['browserPagesByWorkspace'] = {}
  const tabsPatch: AppState['browserTabsByWorktree'] = {}
  for (const worktreeId of worktreeIds) {
    const names = published.get(environmentId)?.get(worktreeId)
    const tabs = state.browserTabsByWorktree[worktreeId]
    if (!names?.size || !tabs) {
      continue
    }
    const nextTabs = tabs.map((tab) => {
      const pages = state.browserPagesByWorkspace[tab.id] ?? []
      const nextPages = pages.map((page) => named(page, names.get(page.id)))
      if (nextPages.some((page, i) => page !== pages[i])) {
        pagesPatch[tab.id] = nextPages
      }
      return named(tab, names.get(tab.activePageId ?? tab.pageIds?.[0] ?? tab.id))
    })
    if (nextTabs.some((tab, i) => tab !== tabs[i])) {
      tabsPatch[worktreeId] = nextTabs
    }
  }
  const hasPages = Object.keys(pagesPatch).length > 0
  const hasTabs = Object.keys(tabsPatch).length > 0
  if (!hasPages && !hasTabs) {
    return null
  }
  return {
    ...(hasPages
      ? { browserPagesByWorkspace: { ...state.browserPagesByWorkspace, ...pagesPatch } }
      : {}),
    ...(hasTabs ? { browserTabsByWorktree: { ...state.browserTabsByWorktree, ...tabsPatch } } : {})
  }
}

function named<T extends { title: string; faviconUrl: string | null }>(
  record: T,
  page: HostPage | undefined
): T {
  if (!page) {
    return record
  }
  const title = page.title || record.title
  const faviconUrl = page.faviconUrl === undefined ? record.faviconUrl : page.faviconUrl
  return title === record.title && faviconUrl === record.faviconUrl
    ? record
    : { ...record, title, faviconUrl }
}
