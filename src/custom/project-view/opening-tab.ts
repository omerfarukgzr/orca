// Opening a tab of another project shows the tab last front there for a moment, and Orca reads that one as
// seen. Until the asked tab is front, the project's screen reads nothing.
import { isCustomFeatureEnabled } from '../features'

/** Longest the asked tab may take to come front; after it, what is on screen counts as seen again. */
export const OPENING_LIMIT_MS = 1500

type ScreenState = {
  activeWorktreeId: string | null
  groupsByWorktree: Readonly<Record<string, readonly { activeTabId: string | null }[]>>
  unifiedTabsByWorktree: Readonly<Record<string, readonly { id: string; entityId: string }[]>>
}

let opening: { worktreeId: string; tabId: string } | null = null
let timer: ReturnType<typeof setTimeout> | undefined
const expiryListeners = new Set<() => void>()

function finish(): void {
  opening = null
  clearTimeout(timer)
}

/** `tabId` is the tab's own id or its terminal's or page's; call right before its workspace comes front. */
export function noteOpeningTab(
  worktreeId: string,
  tabId: string,
  settings: object | null | undefined
): void {
  finish()
  if (!isCustomFeatureEnabled('read-only-opened', settings)) {
    return
  }
  opening = { worktreeId, tabId }
  timer = setTimeout(() => {
    finish()
    expiryListeners.forEach((rescan) => rescan())
  }, OPENING_LIMIT_MS)
}

/** True while the workspace on screen still shows another tab than the one being opened in it. */
export function isPassingThrough(state: ScreenState): boolean {
  if (!opening || state.activeWorktreeId !== opening.worktreeId) {
    return false
  }
  const { worktreeId, tabId } = opening
  const tabs = state.unifiedTabsByWorktree[worktreeId] ?? []
  const shown = (state.groupsByWorktree[worktreeId] ?? []).some(({ activeTabId }) =>
    tabs.some((tab) => tab.id === activeTabId && (tab.id === tabId || tab.entityId === tabId))
  )
  if (shown) {
    finish()
  }
  return !shown
}

/** Orca stamps the tab it finds front in a workspace as focused; one only passed through is not. */
export function isPassedTab(worktreeId: string, tab: { id: string; entityId: string }): boolean {
  return (
    opening?.worktreeId === worktreeId && tab.id !== opening.tabId && tab.entityId !== opening.tabId
  )
}

/** What reads the screen looks again if the asked tab never came. */
export function whenOpeningExpires(rescan: () => void): () => void {
  expiryListeners.add(rescan)
  return () => {
    expiryListeners.delete(rescan)
  }
}
