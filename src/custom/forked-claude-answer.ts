// Claude Code can move a pane's conversation into a background job. Orca declines that job's hooks and
// learns of its finish from the terminal, which carries no answer. The job's transcript has it.
import type { AgentHookEventPayload } from '../shared/agent-hook-listener/listener-event'
import type { EnrichedAgentHookEventPayload } from '../main/agent-hooks/server/rows/status-row-types'
import type { StopReplyReads } from '../main/agent-hooks/server/turns/stop-reply-reads'
import { isLeadDoneUnderMonitoring } from '../shared/agent-status/lifecycle/agent-lead-status-fold'
import { isCustomFeatureEnabled } from './features'

type FinishedRow = Pick<
  AgentHookEventPayload,
  'payload' | 'providerSession' | 'agentPresence' | 'hostTurn' | 'connectionId'
>

/** The pane's owner keeps the first session's id; the row points at the background job's. */
export function isMovedClaudeRow(row: Omit<FinishedRow, 'connectionId'> | undefined): boolean {
  const firstSession = row && (row.agentPresence?.session ?? lastHookSession(row))
  return (
    row?.payload.agentType === 'claude' &&
    firstSession !== undefined &&
    row.providerSession !== undefined &&
    row.providerSession.id !== firstSession &&
    (isCustomFeatureEnabled('claude-notice') || isCustomFeatureEnabled('background-shell-status'))
  )
}

/** A row can lose its owner after the move; its turn record still names the last session a hook spoke for. */
function lastHookSession(row: Pick<FinishedRow, 'hostTurn'>): string | undefined {
  const [source, session] = row.hostTurn?.owner.split(':') ?? []
  return source === 'claude' && session ? session : undefined
}

/** Reads the answer from the transcript when a moved conversation finished without it. */
export function readForkedClaudeAnswer(
  reads: Pick<StopReplyReads, 'follow'>,
  rowBefore: EnrichedAgentHookEventPayload | undefined,
  row: EnrichedAgentHookEventPayload | undefined
): void {
  const stopTranscriptPath = row && forkedAnswerPath(row)
  if (stopTranscriptPath) {
    const body = { payload: { transcript_path: stopTranscriptPath } }
    reads.follow('claude', body, rowBefore, row, { event: null, stopTranscriptPath })
  }
}

function forkedAnswerPath(row: FinishedRow): string | undefined {
  const { payload, providerSession } = row
  return row.connectionId === null &&
    isMovedClaudeRow(row) &&
    isCustomFeatureEnabled('claude-notice') &&
    (payload.state === 'done' || isLeadDoneUnderMonitoring(payload)) &&
    payload.sessionBoundary !== true &&
    payload.interrupted !== true &&
    (payload.mainAgent?.outcome === undefined || payload.mainAgent.outcome === 'success') &&
    !payload.lastAssistantMessage?.trim()
    ? providerSession?.transcriptPath
    : undefined
}
