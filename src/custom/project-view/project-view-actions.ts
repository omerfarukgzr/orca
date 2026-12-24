import { useAppStore } from '@/store/index'
import { activateWorktreeFromSidebar } from '@/lib/workspace/activation/sidebar-worktree-activation'
import { dispatchWorkspaceTabCommand } from '@/lib/workspace/tabs/workspace-tab-commands'
import { focusTerminalTabSurface } from '@/components/terminal-pane/input/focus/focus-terminal-tab-surface'
import { activateStructuredAgentSessionTab } from '@/lib/agent-session/structured-agent-session-tab-activation'
import type { ExecutionHostId } from '../../shared/execution-host/execution-host'
import { noteOpeningTab } from './opening-tab'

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
export async function openProjectTab(
  worktreeId: string,
  tabId: string,
  executionHostId?: ExecutionHostId
): Promise<void> {
  if (useAppStore.getState().activeWorktreeId !== worktreeId) {
    noteOpeningTab(worktreeId, tabId, useAppStore.getState().settings)
    const waking = activateWorktreeFromSidebar(worktreeId, executionHostId)
    const opened = useAppStore.getState().activeWorktreeId === worktreeId
    await waking
    // The user went on to another workspace meanwhile; showing this tab now would take its focus.
    if (opened && useAppStore.getState().activeWorktreeId !== worktreeId) {
      return
    }
  }
  showTab(worktreeId, tabId)
}

/** The row's × is the tab strip's close. */
export function closeProjectTab(worktreeId: string, tabId: string): void {
  dispatchWorkspaceTabCommand({ type: 'close', target: { kind: 'tab', worktreeId, tabId } })
}
