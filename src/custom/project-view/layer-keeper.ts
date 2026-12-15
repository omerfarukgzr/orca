import { useAppStore } from '@/store/index'
import type { AppState } from '@/store/types'
import { afterPendingTab } from '@/runtime/workspace-layout/intents/layout-owner-pending-tabs'
import type { Tab, TabGroup } from '../../shared/workspace-layout/tab-groups/tab-types'
import { getRepoIdFromWorktreeId } from '../../shared/worktree/id'
import { customLog } from '../event-log/custom-log'
import { closeSuccessor, setCloseSuccessorPicker } from './close-successor'
import { projectGroupIds } from './project-groups'
import { openProjectTab } from './project-view-actions'
import { isBrowser, isProjectViewEnabled } from './project-view-model'
import type { TabVisit } from './visit-history'
import { frontTab, recentVisits } from './visit-navigation'

type ClosedFront = { worktreeId: string; closed: Tab; group: TabGroup | undefined; listed: boolean }

const isListed = (state: AppState, worktreeId: string): boolean =>
  (state.worktreesByRepo[getRepoIdFromWorktreeId(worktreeId)] ?? []).some(
    (w) => w.id === worktreeId
  )

/** The closed tab's own strip first (the loose worktrees share one), then the rest of the project. */
function successorOf(
  state: AppState,
  hit: Pick<ClosedFront, 'worktreeId' | 'closed' | 'group'>
): TabVisit | null {
  const { loose, pinned } = projectGroupIds(state, getRepoIdFromWorktreeId(hit.worktreeId))
  const own = pinned.includes(hit.worktreeId)
    ? [hit.worktreeId]
    : [...new Set([hit.worktreeId, ...loose])]
  return closeSuccessor({
    closed: hit.closed,
    group: hit.group,
    scopes: [own, [...loose, ...pinned]],
    tabsByWorktree: state.unifiedTabsByWorktree,
    recent: recentVisits()
  })
}

/** The tab a close just took from the front, with its group as it was. Closing a worktree's last tab
 *  also clears the active worktree, in the same update or the next one. */
function closedFrontTab(state: AppState, prev: AppState): ClosedFront | null {
  const worktreeId = prev.activeWorktreeId
  if (!worktreeId || (state.activeWorktreeId !== null && state.activeWorktreeId !== worktreeId)) {
    return null
  }
  const before = prev.unifiedTabsByWorktree[worktreeId]
  const after = state.unifiedTabsByWorktree[worktreeId] ?? []
  if (!before || before === after || after.length >= before.length) {
    return null
  }
  const group = (prev.groupsByWorktree[worktreeId] ?? []).find(
    (g) => g.id === prev.activeGroupIdByWorktree[worktreeId]
  )
  const closed = before.find((tab) => tab.id === group?.activeTabId)
  if (!closed || after.some((tab) => tab.id === closed.id)) {
    return null
  }
  if (isBrowser(closed) !== (prev.activeTabType === 'browser')) {
    return null
  }
  return { worktreeId, closed, group, listed: isListed(prev, worktreeId) }
}

function showSuccessor(hit: ClosedFront, settled: boolean): void {
  const now = useAppStore.getState()
  if (now.activeWorktreeId !== null && now.activeWorktreeId !== hit.worktreeId) {
    return
  }
  // A deleted worktree has Orca's own successor.
  if (hit.listed && !isListed(now, hit.worktreeId)) {
    return
  }
  const target = successorOf(now, hit)
  const shown = frontTab(now)?.tab
  if (!target || shown?.id === target.tabId) {
    return
  }
  // By the second look the user may have moved on within the layer; only a wrong layer is corrected.
  if (settled && shown && isBrowser(shown) === isBrowser(hit.closed)) {
    return
  }
  customLog('project-view', 'close-successor', { closed: hit.closed.id, tabId: target.tabId })
  void openProjectTab(target.worktreeId, target.tabId)
}

/** ⌘W and every other close stay in the project and, while it has tabs, in the closed tab's layer. */
function keepLayerOnClose(state: AppState, prev: AppState): void {
  if (
    state.unifiedTabsByWorktree === prev.unifiedTabsByWorktree ||
    !isProjectViewEnabled(state.settings)
  ) {
    return
  }
  const hit = closedFrontTab(state, prev)
  if (!hit) {
    return
  }
  queueMicrotask(() => showSuccessor(hit, false))
  // A page's close is answered by main: its frame drops the tab, and Orca selects once more after it.
  afterPendingTab(hit.closed.id, () => queueMicrotask(() => showSuccessor(hit, true)))
}

const LAYER_KEEPER_KEY = '__orcaCustomProjectViewLayerKeeper'

export function installProjectViewLayerKeeper(): void {
  const previous = Reflect.get(globalThis, LAYER_KEEPER_KEY) as (() => void) | undefined
  previous?.()
  setCloseSuccessorPicker((closingTabId) => {
    const state = useAppStore.getState()
    if (!isProjectViewEnabled(state.settings)) {
      return null
    }
    for (const [worktreeId, tabs] of Object.entries(state.unifiedTabsByWorktree)) {
      const closed = tabs.find((tab) => tab.id === closingTabId)
      if (closed) {
        const group = state.groupsByWorktree[worktreeId]?.find((g) => g.id === closed.groupId)
        return successorOf(state, { worktreeId, closed, group })?.tabId ?? null
      }
    }
    return null
  })
  Reflect.set(globalThis, LAYER_KEEPER_KEY, useAppStore.subscribe(keepLayerOnClose))
}
