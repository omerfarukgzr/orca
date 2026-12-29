// A paired Mac can learn that Claude finished before the answer's text arrives, and the notice then has
// nothing to say. Hold that notice for a moment and send it with the text.
import type { AgentStatusEntry } from '../shared/agent-status/contracts/agent-status-types'
import type { NotificationDispatchRequest } from '../shared/notifications/notification-settings-types'
import { mainAgentState } from '../shared/agent-status/lifecycle/main-agent-status'
import { customLog } from './event-log/custom-log'
import { isCustomFeatureEnabled } from './features'

/** Longest a finish waits for its text; after it the notice goes out without. */
export const ANSWER_WAIT_MS = 4000

type RowSource = {
  read: () =>
    | Pick<
        AgentStatusEntry,
        'state' | 'mainAgent' | 'lastAssistantMessage' | 'lastAssistantMessageIsToolOutput'
      >
    | undefined
  subscribe: (onChange: () => void) => () => void
}

function lacksAnswer(request: NotificationDispatchRequest): boolean {
  return (
    request.source === 'agent-task-complete' &&
    request.agentType === 'claude' &&
    request.agentState === 'done' &&
    (request.agentTurnOutcome === undefined || request.agentTurnOutcome === 'success') &&
    !request.agentLastAssistantMessage?.trim()
  )
}

/** Calls `send` once: at once when nothing is missing, else when the pane's row has the answer, a new turn
 *  starts there, or the wait ends. */
export function sendWithClaudeAnswer(
  request: NotificationDispatchRequest,
  row: RowSource,
  settings: object | null | undefined,
  send: (request: NotificationDispatchRequest) => void
): void {
  if (!lacksAnswer(request) || !isCustomFeatureEnabled('claude-notice', settings)) {
    send(request)
    return
  }
  const startedAt = Date.now()
  let sent = false
  let unsubscribe = (): void => {}
  let timer: ReturnType<typeof setTimeout> | undefined
  const finish = (answer?: string): void => {
    if (sent) {
      return
    }
    sent = true
    clearTimeout(timer)
    unsubscribe()
    customLog('claude-notice', 'waited for answer', {
      waitedMs: Date.now() - startedAt,
      found: answer !== undefined
    })
    send(answer === undefined ? request : { ...request, agentLastAssistantMessage: answer })
  }
  const check = (): void => {
    const current = row.read()
    if (current && mainAgentState(current) !== 'done') {
      // The next turn began; its text is not this finish's answer.
      finish()
    } else if (
      current?.lastAssistantMessage?.trim() &&
      current.lastAssistantMessageIsToolOutput !== true
    ) {
      finish(current.lastAssistantMessage)
    }
  }
  timer = setTimeout(() => finish(), ANSWER_WAIT_MS)
  unsubscribe = row.subscribe(check)
  check()
}
