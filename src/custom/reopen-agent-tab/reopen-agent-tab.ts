import type { AppState } from '@/store/types'
import { getLaunchConfigForEntry } from '@/store/slices/agent-status/launch-config/agent-status-launch-config'
import { sleepingRecordFromEntry } from '@/store/slices/agent-status/sleep-recovery/agent-status-sleeping-records'
import { restoreRecentlyClosedTabPosition } from '@/store/slices/tabs/recently-closed-tab-position'
import type { SleepingAgentSessionRecord } from '../../shared/agent-session/lifecycle/agent-session-resume'
import type { ClosedTerminalTabSnapshot } from '@/store/terminals/tabs/recently-closed-terminal-tabs'
import { isCustomFeatureEnabled } from '../features'
import { customLog } from '../event-log/custom-log'
import type { launchSleepingAgentSession } from '@/lib/agent-session/resume/sleeping-agent-session-launch'

/** The agent a user-closed tab was running, so ⌘⇧T resumes its conversation instead of a bare shell.
 *  Read while the tab's snapshot is taken: the PTY kill is async, so the agent's status is still here.
 *  The focused pane wins in a split; a pane back at its shell prompt has nothing to resume. */
export function captureClosedAgentResume(
  state: AppState,
  worktreeId: string,
  tabId: string
): { agentResume?: SleepingAgentSessionRecord } {
  if (!isCustomFeatureEnabled('reopen-agent-tab', state.settings)) {
    return {}
  }
  const prefix = `${tabId}:`
  const atShell = (paneKey: string): boolean =>
    state.paneForegroundAgentByPaneKey[paneKey]?.shellForeground === true
  const records: SleepingAgentSessionRecord[] = []
  const livePaneKeys = new Set<string>()
  const capturedAt = Date.now()
  for (const [paneKey, entry] of state.agentStatusByPaneKey) {
    if (!paneKey.startsWith(prefix) || atShell(paneKey) || entry.restoredUnconfirmed === true) {
      continue
    }
    livePaneKeys.add(paneKey)
    const record = sleepingRecordFromEntry({
      state,
      entry,
      worktreeId,
      capturedAt,
      launchConfig: getLaunchConfigForEntry(state, entry)
    })
    if (record) {
      records.push(record)
    }
  }
  // A slept or cold-restored pane keeps its conversation only in the sleeping record.
  for (const [paneKey, record] of Object.entries(state.sleepingAgentSessionsByPaneKey)) {
    if (
      (paneKey.startsWith(prefix) || record.tabId === tabId) &&
      !livePaneKeys.has(paneKey) &&
      !atShell(paneKey)
    ) {
      records.push(record)
    }
  }
  const activeLeafId = state.terminalLayoutsByTabId[tabId]?.activeLeafId
  const focused = activeLeafId
    ? records.find((r) => r.paneKey === `${prefix}${activeLeafId}`)
    : null
  const agentResume = focused ?? [...records].sort((a, b) => b.updatedAt - a.updatedAt)[0]
  return agentResume ? { agentResume } : {}
}

type ResumeLauncher = typeof launchSleepingAgentSession

// Registered once by the renderer entry: the launcher reaches back into the store this slice belongs to.
let launchResume: ResumeLauncher | null = null

export function registerAgentTabResumeLauncher(launcher: ResumeLauncher): void {
  launchResume = launcher
}

export function getAgentTabResumeLauncher(): ResumeLauncher | null {
  return launchResume
}

/** Reopens a closed agent tab through Orca's own sleeping-agent resume, at the tab's old place and name.
 *  False leaves upstream's plain-shell reopen to run. */
export function reopenClosedAgentTab(
  get: () => AppState,
  worktreeId: string,
  snapshot: ClosedTerminalTabSnapshot,
  onReopened?: (tabId: string) => void
): boolean {
  const record = snapshot.agentResume
  if (!record || !launchResume) {
    return false
  }
  customLog('reopen-agent-tab', 'resume closed agent tab', { worktreeId, agent: record.agent })
  return launchResume(
    { ...record, worktreeId },
    {
      onSessionLaunched: (tabId) => {
        if (snapshot.customTitle) {
          get().setTabCustomTitle(tabId, snapshot.customTitle)
        }
        if (snapshot.color) {
          get().setTabColor(tabId, snapshot.color)
        }
        restoreRecentlyClosedTabPosition(get, worktreeId, tabId, snapshot.position)
        onReopened?.(tabId)
      }
    }
  )
}
