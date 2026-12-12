import type { AppState } from '@/store/types'
import type { Worktree } from '../../shared/worktree/types'

/** Loose worktrees (main first) share the project's list; a side worktree pinned in Orca stands apart. */
export function projectGroupIds(
  state: Pick<AppState, 'worktreesByRepo'>,
  repoId: string
): { loose: string[]; pinned: string[] } {
  const worktrees = (state.worktreesByRepo[repoId] ?? []).filter((w) => !w.isArchived)
  const sorted = [...worktrees].sort((a, b) => Number(b.isMainWorktree) - Number(a.isMainWorktree))
  const pinnedApart = (w: Worktree): boolean => w.isPinned && !w.isMainWorktree
  return {
    loose: sorted.filter((w) => !pinnedApart(w)).map((w) => w.id),
    pinned: sorted.filter(pinnedApart).map((w) => w.id)
  }
}
