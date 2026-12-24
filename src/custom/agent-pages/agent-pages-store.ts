// Pages an agent opened with `orca tab create`: whose they are, and whether the user has seen them.
// The agent's `orca tab close` closes a page nobody looked at; a page the user has seen stays for the
// user to close.
import type { AppState } from '../../renderer/src/store/types'
import type { AgentType } from '../../shared/agent-status/contracts/agent-status-types'
import { isCustomFeatureEnabled } from '../features'
import { customLog } from '../event-log/custom-log'

export type AgentPage = {
  /** The agent's terminal tab (ORCA_TAB_ID). */
  callerTabId: string
  agent: AgentType
  /** Not on screen since it opened. Absent on a page seen, or filed before this was kept. */
  unseen?: true
}

/** By browser tab id (a sidebar row's entityId). */
export type AgentPages = Readonly<Record<string, AgentPage>>

type PagesState = Pick<
  AppState,
  | 'agentStatusByPaneKey'
  | 'browserPagesByWorkspace'
  | 'browserTabsByWorktree'
  | 'settings'
  | 'unifiedTabsByWorktree'
>

const STORAGE_KEY = 'orca-custom:agent-pages'
const listeners = new Set<() => void>()
let pages: AgentPages | null = null

// A new tab reaches the store a moment after it is filed, so with several opened at once a missing tab
// is not yet a closed one.
const TAB_ARRIVES_WITHIN_MS = 60_000
const filedAt = new Map<string, number>()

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

/** Files a page `tab create` just opened under its agent. A terminal without an agent owns nothing:
 *  there the command is the user's own. */
export function recordAgentPage(
  state: PagesState,
  callerTabId: string | undefined,
  browserTabId: string
): void {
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
  const now = Date.now()
  for (const [id, at] of filedAt) {
    if (now - at >= TAB_ARRIVES_WITHIN_MS) {
      filedAt.delete(id)
    }
  }
  filedAt.set(browserTabId, now)
  save({
    ...Object.fromEntries(
      Object.entries(getAgentPages()).filter(([id]) => open.has(id) || filedAt.has(id))
    ),
    [browserTabId]: {
      callerTabId,
      agent,
      unseen: true
    }
  })
}

const tabOfPage = (state: PagesState, pageOrTabId: string): string | undefined =>
  Object.values(state.browserTabsByWorktree)
    .flat()
    .find(
      ({ id }) =>
        id === pageOrTabId ||
        state.browserPagesByWorkspace[id]?.some((page) => page.id === pageOrTabId)
    )?.id

/** The user has seen these pages: from now on they are the user's to close. */
export function markPagesSeen(state: PagesState, pageOrTabIds: readonly string[]): void {
  const all = getAgentPages()
  const seen = new Set(pageOrTabIds.map((id) => tabOfPage(state, id)))
  if (Object.entries(all).some(([id, page]) => page.unseen && seen.has(id))) {
    save(
      Object.fromEntries(
        Object.entries(all).map(([id, { unseen, ...page }]) => [
          id,
          unseen && !seen.has(id) ? { ...page, unseen } : page
        ])
      )
    )
  }
}

/** Only a page known to be unseen is not the user's. Orca also stamps `lastFocusedAt` on tabs it picked
 *  itself; such a page stays open rather than risk closing one the user reads. */
function isSeen(state: PagesState, tabId: string): boolean {
  return (
    !getAgentPages()[tabId]?.unseen ||
    Object.values(state.unifiedTabsByWorktree)
      .flat()
      .some((tab) => tab.entityId === tabId && Boolean(tab.lastFocusedAt))
  )
}

/** Whether an agent's `tab close` leaves the page open: one the user has seen is closed by the user. */
export function keepAgentPage(
  state: PagesState,
  callerTabId: string | undefined,
  pageOrTabId: string
): boolean {
  if (!callerTabId || !isAgentPagesEnabled(state.settings)) {
    return false
  }
  const tabId = tabOfPage(state, pageOrTabId)
  // In a plain terminal the command is the user's own.
  if (!tabId || (!getAgentPages()[tabId] && !agentOf(state, callerTabId))) {
    return false
  }
  const keep = isSeen(state, tabId)
  customLog('agent-pages', keep ? 'page kept open' : 'unseen page closed', { callerTabId, tabId })
  return keep
}
