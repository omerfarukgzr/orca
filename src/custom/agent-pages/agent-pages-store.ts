// Pages an agent opened with `orca tab create`: whose they are, and which ones the agent is done with.
// The agent's `orca tab close` only marks its page finished; the page stays for the user to look at and
// close, and the agent's next `tab create` goes on in it, so finished pages do not pile up.
import type { AppState } from '../../renderer/src/store/types'
import type { AgentType } from '../../shared/agent-status/contracts/agent-status-types'
import { isCustomFeatureEnabled } from '../features'
import { customLog } from '../event-log/custom-log'

export type AgentPage = {
  /** The agent's terminal tab (ORCA_TAB_ID). */
  callerTabId: string
  agent: AgentType
  /** Browser profile the agent asked for; '' is the default. */
  profile: string
  /** When the agent said it was done with the page. */
  finishedAt?: number
}

/** By browser tab id (a sidebar row's entityId). */
export type AgentPages = Readonly<Record<string, AgentPage>>

type PagesState = Pick<
  AppState,
  'agentStatusByPaneKey' | 'browserPagesByWorkspace' | 'browserTabsByWorktree' | 'settings'
>

type CreateRequest = {
  url: string
  callerTabId?: string
  sessionProfileId?: string | null
  browserPageId?: string
  browserTabId?: string
  split?: string
  activate?: boolean
}

const STORAGE_KEY = 'orca-custom:agent-pages'
const listeners = new Set<() => void>()
let pages: AgentPages | null = null

function load(): AgentPages {
  try {
    const raw: unknown = JSON.parse(globalThis.localStorage?.getItem(STORAGE_KEY) ?? '{}')
    return raw && typeof raw === 'object' ? (raw as AgentPages) : {}
  } catch {
    return {}
  }
}

export function getAgentPages(): AgentPages {
  return (pages ??= load())
}

export function subscribeAgentPages(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function save(next: AgentPages): void {
  pages = next
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch (error) {
    console.warn('[agent-pages] not saved:', error)
  }
  listeners.forEach((listener) => listener())
}

export const isAgentPagesEnabled = (settings: AppState['settings']): boolean =>
  isCustomFeatureEnabled('agent-pages', settings)

const agentOf = (state: PagesState, callerTabId: string): AgentType | null => {
  for (const [paneKey, entry] of state.agentStatusByPaneKey) {
    if (paneKey.startsWith(`${callerTabId}:`)) {
      return entry.agentType ?? null
    }
  }
  return null
}

/** The agent's finished page to go on in, or null to open a new one. `--focus` shows the user a page
 *  and a create without an address wants an empty one, so both open new. */
export function takeFinishedAgentPage(
  state: PagesState,
  request: CreateRequest,
  worktreeId: string
): string | null {
  const { callerTabId } = request
  if (
    !callerTabId ||
    !isAgentPagesEnabled(state.settings) ||
    request.activate ||
    request.split ||
    request.browserPageId ||
    request.browserTabId ||
    !request.url ||
    request.url === 'about:blank'
  ) {
    return null
  }
  const all = getAgentPages()
  const tab = (state.browserTabsByWorktree[worktreeId] ?? [])
    .filter(({ id }) => {
      const page = all[id]
      return (
        page?.finishedAt !== undefined &&
        page.callerTabId === callerTabId &&
        page.profile === (request.sessionProfileId ?? '')
      )
    })
    .sort((a, b) => (all[b.id].finishedAt ?? 0) - (all[a.id].finishedAt ?? 0))[0]
  const pageId = tab && (tab.activePageId ?? state.browserPagesByWorkspace[tab.id]?.[0]?.id)
  if (!tab || !pageId) {
    return null
  }
  const { finishedAt: _finished, ...page } = all[tab.id]
  save({ ...all, [tab.id]: page })
  customLog('agent-pages', 'finished page reused', { callerTabId, tabId: tab.id })
  return pageId
}

/** Files a page `tab create` just opened under its agent. A terminal without an agent owns nothing:
 *  there the command is the user's own. */
export function recordAgentPage(
  state: PagesState,
  request: CreateRequest,
  browserTabId: string
): void {
  const { callerTabId } = request
  const agent =
    callerTabId && isAgentPagesEnabled(state.settings) ? agentOf(state, callerTabId) : null
  if (!callerTabId || !agent) {
    return
  }
  const open = new Set(
    Object.values(state.browserTabsByWorktree)
      .flat()
      .map((tab) => tab.id)
  )
  save({
    ...Object.fromEntries(Object.entries(getAgentPages()).filter(([id]) => open.has(id))),
    [browserTabId]: {
      callerTabId,
      agent,
      profile: request.sessionProfileId ?? ''
    }
  })
}

/** An agent's `tab close` on an agent's page: marks it finished and says it stays. */
export function keepAgentPage(
  state: PagesState,
  callerTabId: string | undefined,
  pageOrTabId: string
): boolean {
  if (!callerTabId || !isAgentPagesEnabled(state.settings)) {
    return false
  }
  const all = getAgentPages()
  const tabId = all[pageOrTabId]
    ? pageOrTabId
    : Object.keys(all).find((id) =>
        state.browserPagesByWorkspace[id]?.some((page) => page.id === pageOrTabId)
      )
  // A tab holding several pages loses just the one asked for, as before.
  if (!tabId || (state.browserPagesByWorkspace[tabId]?.length ?? 0) > 1) {
    return false
  }
  save({ ...all, [tabId]: { ...all[tabId], finishedAt: Date.now() } })
  customLog('agent-pages', 'page kept open', { callerTabId, tabId })
  return true
}
