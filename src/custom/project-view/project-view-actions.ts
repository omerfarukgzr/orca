import { useAppStore } from '@/store/index'
import { activateWorktreeFromSidebar } from '@/lib/workspace/activation/sidebar-worktree-activation'
import { dispatchWorkspaceTabCommand } from '@/lib/workspace/tabs/workspace-tab-commands'
import { focusTerminalTabSurface } from '@/components/terminal-pane/input/focus/focus-terminal-tab-surface'
import { activateStructuredAgentSessionTab } from '@/lib/agent-session/structured-agent-session-tab-activation'
import type { AppState } from '@/store/types'
import { isProjectViewEnabled, resolveSwapTarget, sameLayerSuccessor } from './project-view-model'

export const PROJECT_VIEW_SWAP_EVENT = 'orca-custom:project-view-swap'

/** Same steps as clicking the tab in Orca's tab bar (useTabGroupActivationCommands). */
function showTab(worktreeId: string, tabId: string): void {
  const state = useAppStore.getState()
  const tab = state.unifiedTabsByWorktree[worktreeId]?.find((t) => t.id === tabId)
  if (!tab) {
    return
  }
  if (tab.contentType === 'agent-session') {
    activateStructuredAgentSessionTab({ worktreeId, tabId })
    return
  }
  state.focusGroup(worktreeId, tab.groupId)
  state.activateTab(tab.id)
  if (tab.contentType === 'browser') {
    state.setActiveBrowserTab(tab.entityId, worktreeId)
    state.setActiveTabType('browser', worktreeId)
  } else if (tab.contentType === 'terminal') {
    state.setActiveTab(tab.entityId)
    state.setActiveTabType('terminal', worktreeId)
    const leaf = state.terminalLayoutsByTabId[tab.entityId]?.activeLeafId ?? null
    focusTerminalTabSurface(tab.entityId, leaf)
  }
}

/** A sidebar row: its workspace comes front, then the row's tab, exactly as the tab strip would. */
export async function openProjectTab(worktreeId: string, tabId: string): Promise<void> {
  if (useAppStore.getState().activeWorktreeId !== worktreeId) {
    await activateWorktreeFromSidebar(worktreeId)
  }
  showTab(worktreeId, tabId)
}

/** The row's × is the tab strip's close. */
export function closeProjectTab(worktreeId: string, tabId: string): void {
  dispatchWorkspaceTabCommand({ type: 'close', target: { kind: 'tab', worktreeId, tabId } })
}

export function swapBrowserAndTerminal(): void {
  const state = useAppStore.getState()
  const worktreeId = state.activeWorktreeId
  if (!worktreeId) {
    return
  }
  const activeGroupId = state.activeGroupIdByWorktree[worktreeId]
  const target = resolveSwapTarget({
    tabs: state.unifiedTabsByWorktree[worktreeId],
    frontIsBrowser: state.activeTabType === 'browser'
  })
  if (target.kind === 'activate') {
    showTab(worktreeId, target.tabId)
  } else if (target.kind === 'create-browser' && activeGroupId) {
    void state
      .openNewBrowserTabInActiveWorkspace(activeGroupId)
      .catch((error: unknown) => console.warn('[project-view] browser not opened:', error))
  }
}

type SwapSlot = { run: () => void }
const SLOT_KEY = '__orcaCustomProjectViewSwap'

/** Main catches ⌥Tab natively (page JS never sees it on macOS) and fires PROJECT_VIEW_SWAP_EVENT. */
export function installProjectViewHotkey(): void {
  if (typeof window === 'undefined') {
    return
  }
  const run = (): void => {
    if (isProjectViewEnabled(useAppStore.getState().settings)) {
      swapBrowserAndTerminal()
    }
  }
  const existing = Reflect.get(window, SLOT_KEY) as SwapSlot | undefined
  if (existing) {
    // A reloaded module only swaps the handler; a second listener would swap twice.
    existing.run = run
    return
  }
  const slot: SwapSlot = { run }
  Reflect.set(window, SLOT_KEY, slot)
  window.addEventListener(PROJECT_VIEW_SWAP_EVENT, () => slot.run())
}

/** The tab a close just took from the front of the active workspace, with its group as it was. */
function closedFrontTab(state: AppState, prev: AppState) {
  const worktreeId = state.activeWorktreeId
  if (!worktreeId || worktreeId !== prev.activeWorktreeId) {
    return null
  }
  const before = prev.unifiedTabsByWorktree[worktreeId]
  const after = state.unifiedTabsByWorktree[worktreeId]
  if (!before || !after || before === after || after.length >= before.length) {
    return null
  }
  const group = (prev.groupsByWorktree[worktreeId] ?? []).find(
    (g) => g.id === prev.activeGroupIdByWorktree[worktreeId]
  )
  const closed = before.find((tab) => tab.id === group?.activeTabId)
  if (!closed || after.some((tab) => tab.id === closed.id)) {
    return null
  }
  if ((closed.contentType === 'browser') !== (prev.activeTabType === 'browser')) {
    return null
  }
  return { worktreeId, closed, group, after }
}

/** ⌘W and every other close keep the closed tab's layer in front while it still has tabs. */
function keepLayerOnClose(state: AppState, prev: AppState): void {
  if (!isProjectViewEnabled(state.settings)) {
    return
  }
  const hit = closedFrontTab(state, prev)
  if (!hit) {
    return
  }
  const target = sameLayerSuccessor({ closed: hit.closed, group: hit.group, tabsAfter: hit.after })
  if (!target) {
    return
  }
  const wantBrowser = hit.closed.contentType === 'browser'
  // Orca's close settles its own pick first; correct it only if that pick left the layer.
  queueMicrotask(() => {
    const now = useAppStore.getState()
    if (
      now.activeWorktreeId === hit.worktreeId &&
      (now.activeTabType === 'browser') !== wantBrowser
    ) {
      showTab(hit.worktreeId, target)
    }
  })
}

const LAYER_KEEPER_KEY = '__orcaCustomProjectViewLayerKeeper'

export function installProjectViewLayerKeeper(): void {
  const previous = Reflect.get(globalThis, LAYER_KEEPER_KEY) as (() => void) | undefined
  previous?.()
  Reflect.set(globalThis, LAYER_KEEPER_KEY, useAppStore.subscribe(keepLayerOnClose))
}
