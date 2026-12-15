import type { AppState } from '@/store/types'
import type { Worktree } from '../../shared/worktree/types'

/** Loose worktrees (main first) share the project's list; a side worktree pinned in Orca stands apart.
 * A worktree Orca keeps out of its list (e.g. `.claude/worktrees/*`, which Orca files as agent scratch)
 * still shows here once a tab is open in it: the project view lists what was opened in the project. */
export function projectGroupIds(
  state: Pick<AppState, 'worktreesByRepo' | 'unifiedTabsByWorktree'>,
  repoId: string
): { loose: string[]; pinned: string[] } {
  const all = state.worktreesByRepo[repoId] ?? []
  const worktrees = all.filter((w) => !w.isArchived)
  const sorted = [...worktrees].sort((a, b) => Number(b.isMainWorktree) - Number(a.isMainWorktree))
  const pinnedApart = (w: Worktree): boolean => w.isPinned && !w.isMainWorktree
  const known = new Set(all.map((w) => w.id))
  const prefix = `${repoId}::`
  const unlisted = Object.keys(state.unifiedTabsByWorktree)
    .filter((id) => id.startsWith(prefix) && !known.has(id))
    .filter((id) => (state.unifiedTabsByWorktree[id] ?? []).length > 0)
    .sort()
  return {
    loose: [...sorted.filter((w) => !pinnedApart(w)).map((w) => w.id), ...unlisted],
    pinned: sorted.filter(pinnedApart).map((w) => w.id)
  }
}
