// Claude Code runs every background conversation under one service, which keeps the environment of the
// tab that started it. A conversation from another tab then names that tab as its own ORCA_TAB_ID, so
// the caller is looked up by its conversation instead.
import type { AgentStatusIpcPayload } from '../../shared/agent-status/contracts/agent-status-ipc-payload'
import { customLog } from '../event-log/custom-log'
import { isCustomFeatureEnabled } from '../features'

type Caller = { callerTabId?: string; callerSessionId?: string; splitFromTabId?: string }
type CallerRow = Pick<AgentStatusIpcPayload, 'paneKey' | 'tabId' | 'providerSession' | 'receivedAt'>

const tabOf = (row: CallerRow): string => row.tabId ?? row.paneKey.split(':')[0]!

/** The request with the tab that shows the calling conversation; unchanged when no tab is known to. */
export function withConversationTab<T extends Caller>(
  request: T,
  readRows: () => readonly CallerRow[]
): T {
  const { callerTabId, callerSessionId } = request
  if (!callerTabId || !callerSessionId || !isCustomFeatureEnabled('agent-tab-in-caller-group')) {
    return request
  }
  const rows = readRows().filter((row) => row.providerSession?.id === callerSessionId)
  if (rows.length === 0 || rows.some((row) => tabOf(row) === callerTabId)) {
    return request
  }
  const tabId = tabOf(rows.reduce((a, b) => (b.receivedAt > a.receivedAt ? b : a)))
  customLog('agent-tab-in-caller-group', 'caller found by conversation', { callerTabId, tabId })
  return {
    ...request,
    callerTabId: tabId,
    ...(request.splitFromTabId === callerTabId ? { splitFromTabId: tabId } : {})
  }
}
