// ⌘⇧T on a tab of a paired Mac: the Mac that runs the tab keeps the closed-tab list, so the conversation is
// noted and resumed there. The window's own tabs take reopen-agent-tab.ts instead.
import { randomUUID } from 'node:crypto'
import type { SleepingAgentSessionRecord } from '../../shared/agent-session/lifecycle/agent-session-resume'
import { getConnectionExecutionHostId } from '../../shared/execution-host/execution-host'
import { parsePaneKey } from '../../shared/workspace-layout/stable-pane-id'
import type { WorkspaceSessionState } from '../../shared/workspace-session/workspace-session-state-types'
import type { MobileTerminals } from '../../main/runtime/terminal/launch/mobile-terminals-contract'
import { customLog } from '../event-log/custom-log'
import { isCustomFeatureEnabled } from '../features'

/** The closed tab's agent holds its conversation until its process is gone. */
const HELD_WAIT_MS = 8000
const HELD_RETRY_MS = 250

/** The conversation a closing tab runs, from the resume record main keeps for every pane with an agent;
 *  the focused pane wins in a split. */
export function closingAgentOf(
  session: WorkspaceSessionState | null | undefined,
  tabId: string
): { agentResume?: SleepingAgentSessionRecord } {
  if (!isCustomFeatureEnabled('reopen-agent-tab')) {
    return {}
  }
  const records = Object.values(session?.sleepingAgentSessionsByPaneKey ?? {}).filter(
    (record) => parsePaneKey(record.paneKey)?.tabId === tabId
  )
  const focused = session?.terminalLayoutsByTabId?.[tabId]?.activeLeafId
  const agentResume =
    records.find((record) => parsePaneKey(record.paneKey)?.leafId === focused) ??
    records.toSorted((a, b) => b.updatedAt - a.updatedAt)[0]
  return agentResume ? { agentResume } : {}
}

/** Resumes the conversation in a new tab and answers that tab's entity id; null leaves the plain shell to open. */
export async function resumeClosedAgent(
  terminals: Pick<MobileTerminals, 'resumeAgentSessionInWorkspace'>,
  worktreeId: string,
  record: SleepingAgentSessionRecord
): Promise<string | null> {
  const mutationId = randomUUID()
  const until = Date.now() + HELD_WAIT_MS
  for (;;) {
    const resumed = await terminals.resumeAgentSessionInWorkspace(worktreeId, {
      agent: record.agent,
      providerSession: record.providerSession,
      captureHostId: getConnectionExecutionHostId(record.connectionId),
      launchConfig: record.launchConfig ?? null,
      mutationId
    })
    if (!resumed.ok && resumed.reason === 'held_elsewhere' && Date.now() < until) {
      await new Promise((resolve) => setTimeout(resolve, HELD_RETRY_MS))
      continue
    }
    customLog('reopen-agent-tab', 'resume closed agent tab for a paired Mac', {
      worktreeId,
      agent: record.agent,
      outcome: resumed.ok ? 'resumed' : resumed.reason
    })
    return resumed.ok ? (parsePaneKey(resumed.paneKey)?.tabId ?? null) : null
  }
}
