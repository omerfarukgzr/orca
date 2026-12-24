// Marks an agent's page as seen once it is on a screen: this window's, or a paired Orca's.
import { useAppStore } from '@/store/index'
import type { AppState } from '@/store/types'
import {
  isBrowserPageRemotelyViewed,
  onBrowserRemoteViewerChange
} from '@/runtime/browser/ownership/browser-remote-viewer-store'
import { FLOATING_TERMINAL_WORKTREE_ID } from '../../shared/workspace/identity/floating-workspace-id'
import { isPassingThrough, whenOpeningExpires } from '../project-view/opening-tab'
import { getAgentPages, markPagesSeen, subscribeAgentPages } from './agent-pages-store'

/** The tab each visible group shows. The active group can point at a page while a terminal is in front. */
function tabsOnScreen(state: AppState): string[] {
  return [state.activeWorktreeId, FLOATING_TERMINAL_WORKTREE_ID].flatMap((worktreeId) => {
    if (!worktreeId) {
      return []
    }
    const terminalInFront =
      worktreeId === state.activeWorktreeId && state.activeTabType !== 'browser'
        ? state.activeGroupIdByWorktree[worktreeId]
        : null
    const shown = new Set(
      (state.groupsByWorktree[worktreeId] ?? [])
        .filter((group) => group.id !== terminalInFront)
        .map((group) => group.activeTabId)
    )
    return (state.unifiedTabsByWorktree[worktreeId] ?? [])
      .filter((tab) => tab.contentType === 'browser' && shown.has(tab.id))
      .map((tab) => tab.entityId)
  })
}

function watchScreen(state: AppState, prev?: AppState): void {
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
  if (isPassingThrough(state)) {
    return
  }
  const pages = getAgentPages()
  const seen = tabsOnScreen(state).filter((id) => pages[id]?.unseen)
  if (seen.length > 0) {
    markPagesSeen(state, seen)
  }
}

const INSTALL_KEY = '__orcaCustomAgentPagesSeen'

function install(): void {
  const previous = Reflect.get(globalThis, INSTALL_KEY) as (() => void) | undefined
  previous?.()
  watchScreen(useAppStore.getState())
  const stops = [
    useAppStore.subscribe(watchScreen),
    whenOpeningExpires(() => watchScreen(useAppStore.getState())),
    // A page can be on screen before it is filed.
    subscribeAgentPages(() => watchScreen(useAppStore.getState())),
    onBrowserRemoteViewerChange((pageId) => {
      if (isBrowserPageRemotelyViewed(pageId)) {
        markPagesSeen(useAppStore.getState(), [pageId])
      }
    })
  ]
  Reflect.set(globalThis, INSTALL_KEY, () => stops.forEach((stop) => stop()))
}

if (typeof window !== 'undefined') {
  install()
}
