import { useAppStore } from '@/store/index'
import type { ClaudeRateLimitAccountsState } from '../shared/agent-accounts/managed-account-types'
import type { ClaudeStatusSwitchGroup } from '../renderer/src/components/status-bar/accounts/status-bar-runtime-targets'
import { isCustomFeatureEnabled } from './features'

/** Orca switches the main login and stays on System default: tick the account the main login is on,
 *  instead of a "System default" row. */
export function markActiveClaudeAccount(
  groups: ClaudeStatusSwitchGroup[],
  state: ClaudeRateLimitAccountsState
): ClaudeStatusSwitchGroup[] {
  const email = state.systemDefaultEmail?.trim().toLowerCase()
  if (!email || !isCustomFeatureEnabled('claude-account-switch', useAppStore.getState().settings)) {
    return groups
  }
  const emailById = new Map(state.accounts.map((a) => [a.id, a.email?.trim().toLowerCase()]))
  return groups.map((group) => {
    const systemDefault = group.targets.find((t) => t.id === null)
    if (group.runtimeTarget.runtime !== 'host' || !systemDefault?.active) {
      return group
    }
    const own = group.targets.find((t) => t.id !== null && emailById.get(t.id) === email)
    if (!own) {
      return group
    }
    return {
      ...group,
      targets: group.targets
        .filter((t) => t.id !== null)
        .map((t) => (t === own ? { ...t, active: true } : t))
    }
  })
}
