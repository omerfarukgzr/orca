// Layout frames draw a paired Orca's pages with no name or icon ("New Tab"); its published rows carry both.
import type { AppState } from '../../renderer/src/store/types'
import { publishedPageNames, type HostPageName } from './published-menus'

type PagesState = Pick<AppState, 'browserPagesByWorkspace' | 'browserTabsByWorktree'>

/** The page and tab records that need the published name or icon; null when all have them. */
export function hostPageNamesPatch(
  state: PagesState,
  environmentId: string,
  worktreeIds: Iterable<string>
): Partial<PagesState> | null {
  const pagesPatch: AppState['browserPagesByWorkspace'] = {}
  const tabsPatch: AppState['browserTabsByWorktree'] = {}
  for (const worktreeId of worktreeIds) {
    const names = publishedPageNames(environmentId, worktreeId)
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
  page: HostPageName | undefined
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
