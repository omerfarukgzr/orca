import type { AppState } from '@/store/types'

/** The project's worktrees, main first: they share one list. A worktree Orca keeps out of its list (e.g.
 * `.claude/worktrees/*`, which Orca files as agent scratch) still shows here once a tab is open in it:
 * the project view lists what was opened in the project. */
export function projectWorktreeIds(
  state: Pick<AppState, 'worktreesByRepo' | 'unifiedTabsByWorktree'>,
  repoId: string
): string[] {
  const all = state.worktreesByRepo[repoId] ?? []
  const listed = all
    .filter((w) => !w.isArchived)
    .sort((a, b) => Number(b.isMainWorktree) - Number(a.isMainWorktree))
  const known = new Set(all.map((w) => w.id))
  const prefix = `${repoId}::`
  const unlisted = Object.keys(state.unifiedTabsByWorktree)
    .filter((id) => id.startsWith(prefix) && !known.has(id))
    .filter((id) => (state.unifiedTabsByWorktree[id] ?? []).length > 0)
    .sort()
  return [...listed.map((w) => w.id), ...unlisted]
}
