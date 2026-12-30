import type { AppState } from '@/store/types'

type Source = Pick<AppState, 'worktreesByRepo' | 'unifiedTabsByWorktree'>
type List = { all: Source['worktreesByRepo'][string] | undefined; ids: readonly string[] }
/** Every row of the sidebar asks on every store change, and few of those touch what the list is made of. */
const lists = new WeakMap<Source['unifiedTabsByWorktree'], Map<string, List>>()

/** The project's worktrees, main first: they share one list. A worktree Orca keeps out of its list (e.g.
 * `.claude/worktrees/*`, which Orca files as agent scratch) still shows here once a tab is open in it:
 * the project view lists what was opened in the project. */
export function projectWorktreeIds(state: Source, repoId: string): readonly string[] {
  const known = lists.get(state.unifiedTabsByWorktree) ?? new Map<string, List>()
  lists.set(state.unifiedTabsByWorktree, known)
  const all = state.worktreesByRepo[repoId]
  const last = known.get(repoId)
  if (last && last.all === all) {
    return last.ids
  }
  const ids = readWorktreeIds(state, repoId)
  known.set(repoId, { all, ids })
  return ids
}

function readWorktreeIds(state: Source, repoId: string): string[] {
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
