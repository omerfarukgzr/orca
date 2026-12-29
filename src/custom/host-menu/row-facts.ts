// The one place the project view learns what a row carries: this machine's own rows are computed here,
// a paired Orca's come from the menu it published.
import type { AppState } from '../../renderer/src/store/types'
import { getResolvedExecutionHostIdForWorktree } from '@/lib/workspace/ownership/resolved-worktree-execution-host'
import { parseExecutionHostId } from '../../shared/execution-host/execution-host'
import type { Tab } from '../../shared/workspace-layout/tab-groups/tab-types'
import { getAgentPages, isAgentPagesEnabled } from '../agent-pages/agent-pages-store'
import { getHandoffLinks } from '../handoff-links/handoff-links-live'
import { bundleOf, useBundleStore } from '../tab-bundle/bundle-store'
import { publishedRows } from './published-menus'
import type { HostMenuFacts } from './types'

const SESSION_START = Date.now()
const NO_FACTS: HostMenuFacts = {}
/** When this window first saw a tab's unread mark; the store keeps only that it is there. */
const markedSince = new Map<string, number>()

/** orca-devret titles its tab "<job> · devir". */
const isHandoffTab = (tab: Tab): boolean => /·\s*devir\s*$/.test(tab.customLabel ?? '')

/** A page an agent opened behind, or a handoff, waits until it is first shown. */
const waitsUnopened = (tab: Tab): boolean =>
  !tab.lastFocusedAt &&
  (tab.contentType === 'browser' ? tab.createdAt > SESSION_START : isHandoffTab(tab))

function markSince(state: AppState, tab: Tab): number | undefined {
  if (!state.unreadTerminalTabs[tab.entityId]) {
    markedSince.delete(tab.entityId)
    return undefined
  }
  const since = markedSince.get(tab.entityId) ?? Date.now()
  markedSince.set(tab.entityId, since)
  return since
}

/** A row of this machine, as its own sidebar draws it and as paired Orcas get it. */
export function localRowFacts(state: AppState, tab: Tab): HostMenuFacts {
  const page =
    tab.contentType === 'browser' && isAgentPagesEnabled(state.settings)
      ? getAgentPages()[tab.entityId]
      : undefined
  const links = getHandoffLinks()
  const openerTabId = page?.callerTabId ?? links[tab.entityId] ?? links[tab.id]
  const unopened = waitsUnopened(tab)
  const waitingSince = markSince(state, tab) ?? (unopened ? tab.createdAt : undefined)
  const bundle = tab.isPinned ? undefined : bundleOf(useBundleStore.getState(), tab.entityId)
  return {
    ...(bundle ? { bundle } : {}),
    ...(openerTabId ? { openerTabId } : {}),
    ...(page ? { agent: page.agent } : {}),
    ...(waitingSince ? { waitingSince } : {}),
    ...(unopened ? { unopened } : {})
  }
}

export type RowFacts = {
  openerTabId?: string
  agent?: HostMenuFacts['agent']
  waiting: boolean
  /** A handoff nobody has opened yet. */
  newHandoff: boolean
}

/** Rows a paired Orca runs. This machine runs its SSH rows itself, and tab ids can repeat across machines
 *  whose data was copied, so the workspace's host decides; an unresolved one goes by the published menu. */
export function isPairedRow(state: AppState, worktreeId: string, tab: Tab): boolean {
  const host = getResolvedExecutionHostIdForWorktree(state, worktreeId)
  return host === null
    ? publishedRows().has(tab.entityId)
    : parseExecutionHostId(host)?.kind === 'runtime'
}

export function rowFacts(state: AppState, worktreeId: string, tab: Tab): RowFacts {
  const paired = isPairedRow(state, worktreeId, tab)
  // A paired row drawn before its host's menu arrives claims nothing.
  const facts = paired ? (publishedRows().get(tab.entityId) ?? NO_FACTS) : localRowFacts(state, tab)
  const lookedAt = paired ? (tab.lastFocusedAt ?? 0) : 0
  const waiting = (facts.waitingSince ?? 0) > lookedAt
  return {
    ...(facts.openerTabId ? { openerTabId: facts.openerTabId } : {}),
    ...(facts.agent ? { agent: facts.agent } : {}),
    // This window also hears a paired terminal's bell itself.
    waiting: waiting || Boolean(state.unreadTerminalTabs[tab.entityId]),
    newHandoff: waiting && facts.unopened === true && tab.contentType !== 'browser'
  }
}
