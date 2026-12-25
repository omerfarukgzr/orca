// Claude Code can move a pane's conversation into a background job. Orca declines that job's hooks and
// learns of its finish from the terminal, which carries no answer. The job's transcript has it.
import type { AgentHookEventPayload } from '../shared/agent-hook-listener/listener-event'
import type { EnrichedAgentHookEventPayload } from '../main/agent-hooks/server/server-types'
import type { StopReplyReads } from '../main/agent-hooks/server/stop-reply-reads'
import { isCustomFeatureEnabled } from './features'

type FinishedRow = Pick<
  AgentHookEventPayload,
  'payload' | 'providerSession' | 'agentPresence' | 'connectionId'
>

/** The pane's owner keeps the first session's id; the row points at the background job's. */
export function isMovedClaudeRow(
  row: Pick<FinishedRow, 'payload' | 'providerSession' | 'agentPresence'> | undefined
): boolean {
  return (
    row?.payload.agentType === 'claude' &&
    row.agentPresence?.session !== undefined &&
    row.providerSession !== undefined &&
    row.providerSession.id !== row.agentPresence.session &&
    isCustomFeatureEnabled('claude-notice')
  )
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
    payload.state === 'done' &&
    payload.sessionBoundary !== true &&
    payload.interrupted !== true &&
    (payload.mainAgent?.outcome === undefined || payload.mainAgent.outcome === 'success') &&
    !payload.lastAssistantMessage?.trim()
    ? providerSession?.transcriptPath
    : undefined
}
