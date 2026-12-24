// When an agent's terminal tab closes, the pages it opened and the user never looked at close with it.
import { useAppStore } from '@/store/index'
import type { AppState } from '@/store/types'
import { hasUnsentBrowserNotes } from '@/store/slices/browser/annotations/browser-page-annotation'
import { isUnifiedTabPinned } from '@/store/slices/tabs/closing/pinned-tab-close-guard'
import { customLog } from '../event-log/custom-log'
import { getAgentPages, isAgentPagesEnabled, isSeen } from './agent-pages-store'

/** A tab can leave the store for a moment while main redraws the layout: only one still gone then closed. */
const STILL_GONE_AFTER_MS = 3_000

const terminalIds = (state: AppState): Set<string> =>
  new Set(
    Object.values(state.tabsByWorktree)
      .flat()
      .map((tab) => tab.id)
  )

/** `cleanup` retires a tab whose terminal went on in another one: its agent still runs. */
const isGone = (state: AppState, open: Set<string>, tabId: string): boolean =>
  !open.has(tabId) && state.closedTerminalTabTombstonesByTabId[tabId]?.reason !== 'cleanup'

function closeLeftPages(closedTabId: string): void {
  const state = useAppStore.getState()
  const open = terminalIds(state)
  if (!isAgentPagesEnabled(state.settings) || !isGone(state, open, closedTabId)) {
    return
  }
  for (const [pageTabId, page] of Object.entries(getAgentPages())) {
    const worktreeId = Object.keys(state.browserTabsByWorktree).find((id) =>
      state.browserTabsByWorktree[id].some((tab) => tab.id === pageTabId)
    )
    const users = [page.callerTabId, ...(page.sharedWith ?? [])]
    if (
      !worktreeId ||
      !users.includes(closedTabId) ||
      // Another session was given this page too, and may still be working on it.
      !users.every((tabId) => isGone(state, open, tabId)) ||
      isSeen(state, pageTabId) ||
      isUnifiedTabPinned(state, worktreeId, pageTabId) ||
      hasUnsentBrowserNotes(state, pageTabId)
    ) {
      continue
    }
    customLog('agent-pages', 'left page closed', { callerTabId: closedTabId, tabId: pageTabId })
    // Not the user's close: ⌘⇧T must bring the session back, not this page.
    useAppStore.getState().closeBrowserTab(pageTabId, { reason: 'cleanup' })
  }
}

function watchTerminals(state: AppState, prev: AppState): void {
  if (state.tabsByWorktree === prev.tabsByWorktree) {
    return
  }
  const callers = new Set(
    Object.values(getAgentPages()).flatMap((page) =>
      page.unseen ? [page.callerTabId, ...(page.sharedWith ?? [])] : []
    )
  )
  if (callers.size === 0) {
    return
  }
  const before = terminalIds(prev)
  const now = terminalIds(state)
  for (const tabId of callers) {
    if (before.has(tabId) && !now.has(tabId)) {
      setTimeout(() => closeLeftPages(tabId), STILL_GONE_AFTER_MS)
    }
  }
}

const INSTALL_KEY = '__orcaCustomAgentPagesLeft'

if (typeof window !== 'undefined') {
  const previous = Reflect.get(globalThis, INSTALL_KEY) as (() => void) | undefined
  previous?.()
  Reflect.set(globalThis, INSTALL_KEY, useAppStore.subscribe(watchTerminals))
}
