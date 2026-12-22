import { useAppStore } from '@/store/index'
import type { AppState } from '@/store/types'
import { canNavigateWorktreeHistory } from '@/app-shell/chrome/titlebar-worktree-history-controls'
import { isModalBackdropShown } from '@/lib/overlay-interaction/visible-overlay'
import { selectWorktreeCreationSurfaceShown } from '@/lib/workspace/creation/worktree-creation-surface'
import { issueBrowserGuestNavigation } from '@/components/browser-pane/host-guest/metadata/browser-guest-metadata-cache'
import { webviewRegistry } from '@/components/browser-pane/host-guest/webview-registry'
import type { ExecutionHostId } from '../../shared/execution-host/execution-host'
import type { Tab } from '../../shared/workspace-layout/tab-groups/tab-types'
import { customLog } from '../event-log/custom-log'
import { isBrowser, isProjectViewEnabled } from './project-view-model'
import { openProjectTab } from './project-view-actions'
import { VisitHistory, type TabVisit, type VisitDirection } from './visit-history'

export const PROJECT_VIEW_HISTORY_EVENT = 'orca-custom:project-view-history'
/** Orca shows its own pick for a moment while a tab closes or a worktree opens; those are not visits. */
const SETTLE_MS = 200
const NAVIGATION_TIMEOUT_MS = 2000

const pages = new VisitHistory()
const terminals = new VisitHistory()
let settling: { visit: TabVisit; page: boolean; timer: ReturnType<typeof setTimeout> } | null = null
let navigating: { visit: TabVisit; page: boolean; until: number } | null = null

export function recentVisits(): { pages: readonly string[]; terminals: readonly string[] } {
  return { pages: pages.recent, terminals: terminals.recent }
}

/** The tab on screen: the active group's, unless Orca is showing the other layer. */
export function frontTab(state: AppState): { worktreeId: string; tab: Tab } | null {
  const worktreeId = state.activeWorktreeId
  if (!worktreeId) {
    return null
  }
  const group = state.groupsByWorktree[worktreeId]?.find(
    (g) => g.id === state.activeGroupIdByWorktree[worktreeId]
  )
  const tab = state.unifiedTabsByWorktree[worktreeId]?.find((t) => t.id === group?.activeTabId)
  return tab && isBrowser(tab) === (state.activeTabType === 'browser') ? { worktreeId, tab } : null
}

function commitVisit(): void {
  if (!settling) {
    return
  }
  clearTimeout(settling.timer)
  const { visit, page } = settling
  settling = null
  const line = page ? pages : terminals
  line.visit(visit)
}

function trackFront(state: AppState, prev?: AppState): void {
  if (
    prev &&
    state.activeWorktreeId === prev.activeWorktreeId &&
    state.activeTabType === prev.activeTabType &&
    state.groupsByWorktree === prev.groupsByWorktree &&
    state.activeGroupIdByWorktree === prev.activeGroupIdByWorktree &&
    state.unifiedTabsByWorktree === prev.unifiedTabsByWorktree
  ) {
    return
  }
  const front = frontTab(state)
  if (settling && settling.visit.tabId === front?.tab.id) {
    return
  }
  if (settling) {
    clearTimeout(settling.timer)
    settling = null
  }
  if (!front) {
    return
  }
  if (navigating) {
    if (front.tab.id !== navigating.visit.tabId && Date.now() < navigating.until) {
      return
    }
    navigating = null
  }
  settling = {
    visit: { worktreeId: front.worktreeId, tabId: front.tab.id },
    page: isBrowser(front.tab),
    timer: setTimeout(commitVisit, SETTLE_MS)
  }
}

function navigate(visit: TabVisit, page: boolean, executionHostId?: ExecutionHostId): void {
  navigating = { visit, page, until: Date.now() + NAVIGATION_TIMEOUT_MS }
  void openProjectTab(visit.worktreeId, visit.tabId, executionHostId)
}

/** Where the user is right now, for a key that may be pressed again at once: the tab in front counts as
 *  seen without the settle wait, and a tab still on its way (its worktree is waking) counts as in front. */
export function currentVisit(state: AppState): { tabId: string | null; page: boolean } {
  commitVisit()
  if (
    navigating &&
    Date.now() < navigating.until &&
    navigating.visit.worktreeId === state.activeWorktreeId
  ) {
    return { tabId: navigating.visit.tabId, page: navigating.page }
  }
  return { tabId: frontTab(state)?.tab.id ?? null, page: state.activeTabType === 'browser' }
}

/** Opens a tab the user asked for; it is seen from now on, whatever Orca shows on the way. */
export function visitTab(visit: TabVisit, page: boolean, executionHostId?: ExecutionHostId): void {
  const line = page ? pages : terminals
  line.visit(visit)
  navigate(visit, page, executionHostId)
}

function stepPage(state: AppState, direction: VisitDirection): void {
  const worktreeId = state.activeWorktreeId ?? ''
  const pageId = state.browserTabsByWorktree[worktreeId]?.find(
    (tab) => tab.id === state.activeBrowserTabId
  )?.activePageId
  const webview = pageId ? webviewRegistry.get(pageId) : undefined
  issueBrowserGuestNavigation(webview, (guest) => {
    if (direction === 'back' && guest.canGoBack()) {
      guest.goBack()
    } else if (direction === 'forward' && guest.canGoForward()) {
      guest.goForward()
    }
  })
}

/** Mouse back/forward: a page in front steps its own history, a terminal steps to the tab seen before
 *  it. False leaves the press to Orca (project view off, or Tasks, Settings and the like in front). */
export function stepProjectViewHistory(direction: VisitDirection): boolean {
  const state = useAppStore.getState()
  if (
    !isProjectViewEnabled(state.settings) ||
    state.activeView !== 'terminal' ||
    selectWorktreeCreationSurfaceShown(state) ||
    !canNavigateWorktreeHistory(state) ||
    isModalBackdropShown()
  ) {
    return false
  }
  if (state.activeTabType === 'browser' && state.activeWorktreeId) {
    customLog('project-view', 'history', { direction, layer: 'browser' })
    stepPage(state, direction)
    return true
  }
  commitVisit()
  const target = terminals.step(direction, (visit) =>
    (state.unifiedTabsByWorktree[visit.worktreeId] ?? []).some((tab) => tab.id === visit.tabId)
  )
  customLog('project-view', 'history', { direction, layer: 'terminal', tabId: target?.tabId })
  if (target) {
    navigate(target, false)
  }
  return true
}

const INSTALL_KEY = '__orcaCustomProjectViewVisits'

export function installProjectViewVisits(): void {
  if (typeof window === 'undefined') {
    return
  }
  const previous = Reflect.get(globalThis, INSTALL_KEY) as (() => void) | undefined
  previous?.()
  // Main sends the native swipe here first; preventDefault tells it the press was taken.
  const onHistory = (event: Event): void => {
    const direction: unknown = event instanceof CustomEvent ? event.detail : null
    if ((direction === 'back' || direction === 'forward') && stepProjectViewHistory(direction)) {
      event.preventDefault()
    }
  }
  window.addEventListener(PROJECT_VIEW_HISTORY_EVENT, onHistory)
  trackFront(useAppStore.getState())
  const unsubscribe = useAppStore.subscribe(trackFront)
  Reflect.set(globalThis, INSTALL_KEY, () => {
    window.removeEventListener(PROJECT_VIEW_HISTORY_EVENT, onHistory)
    unsubscribe()
  })
}
