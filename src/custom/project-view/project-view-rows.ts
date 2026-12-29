import { installAgentWorktreeVisibility } from './agent-worktree-visibility'
import { useMemo, useSyncExternalStore } from 'react'
import { useAppStore } from '@/store/index'
import type {
  PinnedWorktreeDisplayPolicy,
  WorktreeGroupBy
} from '../../shared/sidebar-list/row-types'
import { rowsByHost } from './host-line'
import { installProjectViewLayerKeeper } from './layer-keeper'
import { installProjectViewHotkey } from './layer-swap'
import { foldProjectRows, isProjectViewEnabled, layerTabItems } from './project-view-model'
import { installProjectViewVisits } from './visit-navigation'

const projectCards = new WeakMap<object, string>()
let cardedRepoIds: ReadonlySet<string> = new Set()
const cardListeners = new Set<() => void>()

export function projectCardRepoId(row: object): string | null {
  return projectCards.get(row) ?? null
}

/** A project whose card is not in the list: folded (or empty), so its header carries the dot. */
export function useProjectFolded(repoId: string): boolean {
  return useSyncExternalStore(
    (listener) => {
      cardListeners.add(listener)
      return () => cardListeners.delete(listener)
    },
    () => !cardedRepoIds.has(repoId)
  )
}

function foldRows<R extends { type: string }>(rows: R[]): R[] {
  const folded = rowsByHost(foldProjectRows(rows, projectCards))
  cardedRepoIds = new Set(folded.flatMap((row) => projectCards.get(row) ?? []))
  queueMicrotask(() => cardListeners.forEach((listener) => listener()))
  return folded
}

/** WorktreeList hook: the project view always lists by project. */
export function useProjectViewGroupBy(groupBy: WorktreeGroupBy): WorktreeGroupBy {
  const enabled = useAppStore((s) => isProjectViewEnabled(s.settings))
  return enabled ? 'repo' : groupBy
}

/** WorktreeList hook: a worktree pinned in Orca stays in its project, so a project whose worktrees are all
 * pinned still has a card. */
export function useProjectViewPinnedPolicy(
  policy: PinnedWorktreeDisplayPolicy
): PinnedWorktreeDisplayPolicy {
  const enabled = useAppStore((s) => isProjectViewEnabled(s.settings))
  return enabled ? 'duplicate-in-groups' : policy
}

/** WorktreeList hook: Orca's rows, each project's workspaces folded into its card row. */
export function useProjectViewRows<R extends { type: string }>(rows: R[]): R[] {
  const enabled = useAppStore((s) => isProjectViewEnabled(s.settings))
  return useMemo(() => (enabled ? foldRows(rows) : rows), [enabled, rows])
}

/** Tab strip hook: in the project view the strip shows one layer, terminals or pages. */
export function useProjectViewLayerItems<T extends { type: string }>(
  items: T[],
  activeTabType: string | undefined
): T[] {
  const enabled = useAppStore((s) => isProjectViewEnabled(s.settings))
  return useMemo(
    () => (enabled ? layerTabItems(items, activeTabType === 'browser') : items),
    [enabled, items, activeTabType]
  )
}

/** WorktreeList's hooks, under one import. */
export const projectView = {
  useGroupBy: useProjectViewGroupBy,
  usePinnedPolicy: useProjectViewPinnedPolicy,
  useRows: useProjectViewRows
}

installProjectViewHotkey()
installProjectViewLayerKeeper()
installProjectViewVisits()
installAgentWorktreeVisibility()
