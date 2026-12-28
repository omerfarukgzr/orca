import type { AppState } from '@/store/types'
import { getTerminalTabActivityFlags } from '@/components/tab-bar/terminal-tabs/terminal-tab-activity-status'

/** The session in this terminal tab asked something and waits for the answer. */
export function tabWaitsForAnswer(
  state: Pick<AppState, 'agentStatusByPaneKey' | 'agentStatusEpoch'>,
  terminalTabId: string
): boolean {
  return (
    getTerminalTabActivityFlags(state.agentStatusByPaneKey, state.agentStatusEpoch, terminalTabId)
      ?.hasPermission === true
  )
}
