// Claude Code can move a pane's conversation into a background job. Orca declines that job's hooks and
// learns of its finish from the terminal, which carries no answer. The job's transcript has it.
import type { AgentHookEventPayload } from '../shared/agent-hook-listener/listener-event'
import { isCustomFeatureEnabled } from './features'

type FinishedRow = Pick<
  AgentHookEventPayload,
  'payload' | 'providerSession' | 'agentPresence' | 'connectionId'
>

/** Calls `follow` with the transcript to read, when a moved conversation finished without its answer. */
export function forkedClaudeAnswer<Row extends FinishedRow>(
  row: Row | undefined,
  follow: (row: Row, read: { event: null; stopTranscriptPath: string }) => void
): void {
  const stopTranscriptPath = row && forkedAnswerPath(row)
  if (stopTranscriptPath) {
    follow(row, { event: null, stopTranscriptPath })
  }
}

function forkedAnswerPath(row: FinishedRow): string | undefined {
  if (row.connectionId !== null || !isCustomFeatureEnabled('claude-notice')) {
    return undefined
  }
  const { payload, providerSession, agentPresence } = row
  // The pane's owner keeps the first session's id; the row points at the job's.
  const moved =
    agentPresence?.session !== undefined &&
    providerSession !== undefined &&
    providerSession.id !== agentPresence.session
  return moved &&
    payload.agentType === 'claude' &&
    payload.state === 'done' &&
    payload.sessionBoundary !== true &&
    payload.interrupted !== true &&
    (payload.mainAgent?.outcome === undefined || payload.mainAgent.outcome === 'success') &&
    !payload.lastAssistantMessage?.trim()
    ? providerSession.transcriptPath
    : undefined
}
