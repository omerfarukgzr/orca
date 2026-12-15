import type { AppState } from '@/store/types'
import { useAppStore } from '@/store/index'
import { getRecentlyClosedTabPosition } from '@/store/slices/tabs/recently-closed-tab-position'
import { closeTerminalTab } from '@/components/terminal/tab-lifecycle/terminal-tab-actions'
import { getHandoffLinks } from '../handoff-links/handoff-links-live'
import type { HandoffLinks } from '../handoff-links/handoff-links-types'
import { captureClosedAgentResume } from '../reopen-agent-tab/reopen-agent-tab'
import type { ClosedHandoffMember } from './handoff-group-reopen'
import { isCustomFeatureEnabled } from '../features'
import { isProjectViewEnabled } from '../project-view/project-view-model'
import { customLog } from '../event-log/custom-log'

const BUSY = new Set(['working', 'blocked', 'waiting'])

function capsuleOn(state: Pick<AppState, 'settings'>): boolean {
  return (
    isProjectViewEnabled(state.settings) && isCustomFeatureEnabled('handoff-strip', state.settings)
  )
}

/** The opener's followed handoffs in its worktree, grandchildren too, each with the tab it hangs under. */
export function capsuleMembers(
  state: Pick<AppState, 'tabsByWorktree' | 'settings'>,
  worktreeId: string,
  openerId: string,
  links: HandoffLinks = getHandoffLinks()
): { id: string; parentId: string }[] {
  if (!capsuleOn(state)) {
    return []
  }
  const tabs = state.tabsByWorktree[worktreeId] ?? []
  const members: { id: string; parentId: string }[] = []
  const seen = new Set([openerId])
  const walk = (parentId: string): void => {
    for (const tab of tabs) {
      if (!seen.has(tab.id) && links[tab.id] === parentId) {
        seen.add(tab.id)
        members.push({ id: tab.id, parentId })
        walk(tab.id)
      }
    }
  }
  walk(openerId)
  return members
}

function isBusy(state: Pick<AppState, 'agentStatusByPaneKey'>, tabId: string): boolean {
  const prefix = `${tabId}:`
  for (const [paneKey, entry] of state.agentStatusByPaneKey) {
    if (paneKey.startsWith(prefix) && BUSY.has(entry.state)) {
      return true
    }
  }
  return false
}

function worktreeOf(state: Pick<AppState, 'tabsByWorktree'>, tabId: string): string | undefined {
  return Object.entries(state.tabsByWorktree).find(([, tabs]) =>
    tabs.some((t) => t.id === tabId)
  )?.[0]
}

/** Close guard: the PTYs of the opener's handoffs still at work, so closing the capsule asks first. */
export function busyCapsulePtyIds(state: AppState, openerId: string): string[] {
  const worktreeId = worktreeOf(state, openerId)
  if (!worktreeId) {
    return []
  }
  return capsuleMembers(state, worktreeId, openerId)
    .filter(({ id }) => isBusy(state, id))
    .flatMap(({ id }) => state.ptyIdsByTabId?.[id] ?? [])
}

/** The close prompt's note: how many handoffs close with the tab, and how many are still at work. */
export function useCapsuleCloseNote(tabId: string | undefined): string | null {
  return useAppStore((state) => {
    const worktreeId = tabId ? worktreeOf(state, tabId) : undefined
    if (!tabId || !worktreeId) {
      return null
    }
    const members = capsuleMembers(state, worktreeId, tabId)
    if (members.length === 0) {
      return null
    }
    const busy = members.filter(({ id }) => isBusy(state, id)).length
    return busy > 0
      ? `${busy} devir hâlâ çalışıyor. Bu sekmeyle birlikte ${members.length} devir de kapanacak.`
      : `Bu sekmeyle birlikte ${members.length} devir de kapanacak.`
  })
}

function memberSnapshot(state: AppState, worktreeId: string, tabId: string) {
  const tab = (state.tabsByWorktree[worktreeId] ?? []).find((t) => t.id === tabId)
  if (!tab) {
    return null
  }
  const position = getRecentlyClosedTabPosition(state, worktreeId, tabId)
  const lastFocusedAt = (state.unifiedTabsByWorktree[worktreeId] ?? []).find(
    (t) => t.contentType === 'terminal' && t.entityId === tabId
  )?.lastFocusedAt
  return {
    ...(lastFocusedAt ? { lastFocusedAt } : {}),
    ...(tab.startupCwd ? { startupCwd: tab.startupCwd } : {}),
    ...(tab.shellOverride ? { shellOverride: tab.shellOverride } : {}),
    ...(tab.customTitle ? { customTitle: tab.customTitle } : {}),
    ...(tab.color ? { color: tab.color } : {}),
    ...(position ? { position } : {}),
    ...captureClosedAgentResume(state, worktreeId, tabId)
  }
}

/** After the user closed an opener: its handoffs close too, and ride on the opener's ⌘⇧T snapshot so reopening
 *  it brings them back. The members leave nothing of their own on the reopen stack. */
export function closeCapsuleWithOpener(openerId: string, worktreeId: string): void {
  const state = useAppStore.getState()
  const members = capsuleMembers(state, worktreeId, openerId)
  if (members.length === 0) {
    return
  }
  const snapshots: ClosedHandoffMember[] = members.flatMap(({ id, parentId }) => {
    const snapshot = memberSnapshot(state, worktreeId, id)
    return snapshot
      ? [{ ...snapshot, oldId: id, parentId: parentId === openerId ? '' : parentId }]
      : []
  })
  const top = state.recentlyClosedTerminalTabsByWorktree[worktreeId]?.[0]
  if (top && !top.handoffMembers) {
    useAppStore.setState((s) => {
      const stack = s.recentlyClosedTerminalTabsByWorktree[worktreeId] ?? []
      return stack[0] === top
        ? {
            recentlyClosedTerminalTabsByWorktree: {
              ...s.recentlyClosedTerminalTabsByWorktree,
              [worktreeId]: [{ ...top, handoffMembers: snapshots }, ...stack.slice(1)]
            }
          }
        : s
    })
  }
  customLog('handoff-strip', 'capsule closed with opener', { count: members.length })
  for (const { id } of members) {
    closeTerminalTab(id, {
      reason: 'user',
      captureRecentlyClosed: false,
      skipRunningProcessConfirm: true
    })
  }
}
