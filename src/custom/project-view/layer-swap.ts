import { useAppStore } from '@/store/index'
import type { AppState } from '@/store/types'
import { isExecutionHostForWorktree } from '@/lib/workspace/ownership/qualified-worktree-execution-owner'
import { getResolvedExecutionHostIdForWorktree } from '@/lib/workspace/ownership/resolved-worktree-execution-host'
import type { ExecutionHostId } from '../../shared/execution-host/execution-host'
import type { Tab } from '../../shared/workspace-layout/tab-groups/tab-types'
import { getRepoIdFromWorktreeId } from '../../shared/worktree/id'
import { customLog } from '../event-log/custom-log'
import { projectGroupIds } from './project-groups'
import { isProjectViewEnabled, resolveSwapTarget } from './project-view-model'
import { currentVisit, recentVisits, visitTab } from './visit-navigation'

export const PROJECT_VIEW_SWAP_EVENT = 'orca-custom:project-view-swap'

/** The same checkout path of one repo on two hosts: both share a worktree id and its tab list. */
const isOnTwoHosts = (state: AppState, worktreeId: string): boolean =>
  (state.worktreesByRepo[getRepoIdFromWorktreeId(worktreeId)] ?? []).filter(
    (w) => w.id === worktreeId
  ).length > 1

/** Every open tab of the front worktree's project, on the front worktree's host. */
function projectTabs(
  state: AppState,
  frontId: string,
  frontHost: ExecutionHostId | null
): { worktreeId: string; tab: Tab }[] {
  const { loose, pinned } = projectGroupIds(state, getRepoIdFromWorktreeId(frontId))
  return [...new Set([frontId, ...loose, ...pinned])].flatMap((worktreeId) => {
    const shared = isOnTwoHosts(state, worktreeId)
    const worktreeHost = shared ? null : getResolvedExecutionHostIdForWorktree(state, worktreeId)
    return (state.unifiedTabsByWorktree[worktreeId] ?? [])
      .filter((tab) => {
        const host = worktreeHost ?? tab.executionHostId
        return !frontHost || !host || isExecutionHostForWorktree(state, worktreeId, host, frontHost)
      })
      .map((tab) => ({ worktreeId, tab }))
  })
}

let creating = false

function createPage(state: AppState, worktreeId: string): void {
  const groupId = state.activeGroupIdByWorktree[worktreeId]
  if (!groupId || creating) {
    return
  }
  creating = true
  void state
    .openNewBrowserTabInActiveWorkspace(groupId)
    .catch((error: unknown) => console.warn('[project-view] browser not opened:', error))
    .finally(() => {
      creating = false
    })
}

export function swapBrowserAndTerminal(): void {
  const state = useAppStore.getState()
  const worktreeId = state.activeWorktreeId
  if (!worktreeId) {
    return
  }
  const front = currentVisit(state)
  const frontHost = getResolvedExecutionHostIdForWorktree(state, worktreeId)
  const target = resolveSwapTarget({
    open: projectTabs(state, worktreeId, frontHost),
    recent: recentVisits(),
    frontIsBrowser: front.page
  })
  customLog('project-view', 'swap', { from: front.tabId, ...target })
  if (target.kind === 'activate') {
    const host = isOnTwoHosts(state, target.worktreeId) ? (frontHost ?? undefined) : undefined
    visitTab({ worktreeId: target.worktreeId, tabId: target.tabId }, !front.page, host)
  } else if (target.kind === 'create-browser') {
    createPage(state, worktreeId)
  }
}

type SwapSlot = { run: () => void }
const SLOT_KEY = '__orcaCustomProjectViewSwap'

/** Main catches ⌥Tab natively (page JS never sees it on macOS) and fires PROJECT_VIEW_SWAP_EVENT. */
export function installProjectViewHotkey(): void {
  if (typeof window === 'undefined') {
    return
  }
  const run = (): void => {
    if (isProjectViewEnabled(useAppStore.getState().settings)) {
      swapBrowserAndTerminal()
    }
  }
  const existing = Reflect.get(window, SLOT_KEY) as SwapSlot | undefined
  if (existing) {
    // A reloaded module only swaps the handler; a second listener would swap twice.
    existing.run = run
    return
  }
  const slot: SwapSlot = { run }
  Reflect.set(window, SLOT_KEY, slot)
  window.addEventListener(PROJECT_VIEW_SWAP_EVENT, () => slot.run())
}
