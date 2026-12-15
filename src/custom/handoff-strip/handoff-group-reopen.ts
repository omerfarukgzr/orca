// ⌘⇧T side of the handoff capsule. Store-free (the reopen slice imports it), so it is handed the store's get.
import type { AppState } from '@/store/types'
import { replaceTabBuckets } from '@/store/record-transitions/keyed-record-transitions'
import type { ClosedTerminalTabSnapshot } from '@/store/terminals/tabs/recently-closed-terminal-tabs'
import { restoreRecentlyClosedTabPosition } from '@/store/slices/tabs/recently-closed-tab-position'
import { writeHandoffLinks } from '../handoff-links/handoff-links-live'
import type { HandoffLinks } from '../handoff-links/handoff-links-types'
import { getAgentTabResumeLauncher } from '../reopen-agent-tab/reopen-agent-tab'
import { customLog } from '../event-log/custom-log'

/** A handoff closed together with its opener; parentId is the old id of the handoff it hangs under, '' for the
 *  opener itself. */
export type ClosedHandoffMember = Omit<ClosedTerminalTabSnapshot, 'handoffMembers'> & {
  oldId: string
  parentId: string
  /** Set when he had opened it: the sidebar shows a never-opened handoff in blue, so it must not come back blue. */
  lastFocusedAt?: number
}

type SetState = (fn: (s: AppState) => Partial<AppState>) => void

/** Writes an opened member's old focus time onto its new tab, without focusing it. */
function keepOpened(set: SetState, worktreeId: string, tabId: string, at: number): void {
  set((s) => ({
    unifiedTabsByWorktree: replaceTabBuckets(s.unifiedTabsByWorktree, [
      [
        worktreeId,
        (s.unifiedTabsByWorktree[worktreeId] ?? []).map((tab) =>
          tab.contentType === 'terminal' && tab.entityId === tabId && !tab.lastFocusedAt
            ? { ...tab, lastFocusedAt: at }
            : tab
        )
      ]
    ])
  }))
}

/** After ⌘⇧T reopened an opener as newOpenerId: its handoffs come back behind it, linked under it again. */
export function reopenCapsuleMembers(
  get: () => AppState,
  set: SetState,
  worktreeId: string,
  snapshot: ClosedTerminalTabSnapshot,
  newOpenerId: string
): void {
  const members = snapshot.handoffMembers
  if (!members || members.length === 0) {
    return
  }
  const launch = getAgentTabResumeLauncher()
  const newIds = new Map<string, string>()
  const links: HandoffLinks = {}
  const place = (member: ClosedHandoffMember, tabId: string): void => {
    if (member.customTitle) {
      get().setTabCustomTitle(tabId, member.customTitle)
    }
    if (member.color) {
      get().setTabColor(tabId, member.color)
    }
    restoreRecentlyClosedTabPosition(get, worktreeId, tabId, member.position)
    if (member.lastFocusedAt) {
      keepOpened(set, worktreeId, tabId, member.lastFocusedAt)
    }
    newIds.set(member.oldId, tabId)
    links[tabId] = (member.parentId && newIds.get(member.parentId)) || newOpenerId
  }
  for (const member of members) {
    if (member.agentResume && launch) {
      const launched = launch(
        { ...member.agentResume, worktreeId },
        { suppressNavigation: true, onSessionLaunched: (tabId) => place(member, tabId) }
      )
      if (launched) {
        continue
      }
    }
    const tab = get().createTab(worktreeId, member.position?.groupId, member.shellOverride, {
      ...(member.startupCwd ? { startupCwd: member.startupCwd } : {}),
      drawLocally: true,
      activate: false
    })
    place(member, tab.id)
  }
  writeHandoffLinks(links)
  customLog('handoff-strip', 'capsule reopened', { count: members.length })
}
