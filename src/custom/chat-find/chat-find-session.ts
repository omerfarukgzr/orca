import type { ManagedPane } from '@/lib/pane-manager/pane-manager-types'
import { getKnownExecutionHostIdForWorktree } from '@/lib/workspace/ownership/worktree-runtime-owner'
import { useAppStore } from '@/store/index'
import { LOCAL_EXECUTION_HOST_ID } from '../../shared/execution-host/execution-host'
import { makePaneKey } from '../../shared/workspace-layout/stable-pane-id'
import { isCustomFeatureEnabled } from '../features'
import type { ChatFindSession } from './types'

/** The conversation Find reads for this pane; null where the terminal itself holds what is searched. */
export function chatFindSessionOf(
  pane: Pick<ManagedPane, 'leafId' | 'terminal'>,
  tabId: string,
  worktreeId: string
): ChatFindSession | null {
  return window.orcaChatFind &&
    isCustomFeatureEnabled('chat-find', useAppStore.getState().settings) &&
    // Claude's classic screen leaves the conversation in the scrollback, which the terminal's own Find reads.
    pane.terminal.buffer.active.type === 'alternate'
    ? paneClaudeSession(pane, tabId, worktreeId)
    : null
}

/** The conversation of the Claude running in this pane, on this Mac; null for anything else. */
export function paneClaudeSession(
  pane: Pick<ManagedPane, 'leafId'>,
  tabId: string,
  worktreeId: string
): ChatFindSession | null {
  const state = useAppStore.getState()
  if (getKnownExecutionHostIdForWorktree(state, worktreeId) !== LOCAL_EXECUTION_HOST_ID) {
    return null
  }
  const paneKey = makePaneKey(tabId, pane.leafId)
  const live = state.agentStatusByPaneKey.get(paneKey)
  const sleeping = state.sleepingAgentSessionsByPaneKey[paneKey]
  if (
    state.paneForegroundAgentByPaneKey[paneKey]?.shellForeground === true ||
    (live?.agentType ?? sleeping?.agent) !== 'claude'
  ) {
    return null
  }
  const known = live?.providerSession ?? sleeping?.providerSession
  return { paneKey, sessionId: known?.id ?? null, transcriptPath: known?.transcriptPath }
}
