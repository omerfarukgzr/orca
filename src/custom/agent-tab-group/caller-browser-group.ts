// An agent's `orca tab create` opens beside the terminal that ran it: that terminal's workspace and
// group, not whichever browser tab or workspace the user last looked at.
import type { AppState } from '../../renderer/src/store/types'
import { isCustomFeatureEnabled } from '../features'
import { customLog } from '../event-log/custom-log'

type CallerState = Pick<AppState, 'unifiedTabsByWorktree' | 'groupsByWorktree' | 'settings'>

const isCaller = (callerTabId: string) => (tab: { id: string; entityId: string }) =>
  tab.id === callerTabId || tab.entityId === callerTabId

function findCaller(
  state: CallerState,
  callerTabId: string
): { worktreeId: string; groupId: string } | undefined {
  for (const [worktreeId, tabs] of Object.entries(state.unifiedTabsByWorktree)) {
    const tab = tabs.find(isCaller(callerTabId))
    if (tab) {
      return { worktreeId, groupId: tab.groupId }
    }
  }
  return undefined
}

export type CallerPlacement = { worktreeId?: string; groupId?: string }

/**
 * Where the caller's terminal sits. The group counts only inside `requestedWorktreeId` (when one was
 * asked for) and only while it still exists; anything else leaves upstream's placement alone.
 */
export function callerBrowserPlacement(
  state: CallerState,
  callerTabId: string | undefined,
  requestedWorktreeId: string | undefined
): CallerPlacement {
  if (!callerTabId || !isCustomFeatureEnabled('agent-tab-in-caller-group', state.settings)) {
    return {}
  }
  const caller = findCaller(state, callerTabId)
  if (!caller) {
    customLog('agent-tab-in-caller-group', 'caller tab not found', { callerTabId })
    return {}
  }
  if (requestedWorktreeId && requestedWorktreeId !== caller.worktreeId) {
    customLog('agent-tab-in-caller-group', 'caller in another workspace', {
      callerTabId,
      requestedWorktreeId,
      callerWorktreeId: caller.worktreeId
    })
    return {}
  }
  const groupLive = (state.groupsByWorktree[caller.worktreeId] ?? []).some(
    (group) => group.id === caller.groupId
  )
  customLog('agent-tab-in-caller-group', 'placed beside caller', {
    callerTabId,
    worktreeId: caller.worktreeId,
    groupId: groupLive ? caller.groupId : null
  })
  return { worktreeId: caller.worktreeId, ...(groupLive ? { groupId: caller.groupId } : {}) }
}
