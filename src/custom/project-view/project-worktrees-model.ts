import type { DetectedWorktreeListResult, Worktree } from '../../shared/worktree/types'
import {
  areExternalWorktreeInboxPathsEqual,
  getHiddenImportableExternalWorktrees
} from '../../shared/worktree/visibility/external-worktree-inbox'

export type ProjectWorktreeEntry = {
  path: string
  label: string
  /** Shown apart in the project view; main always counts as shown. */
  shown: boolean
  isMain: boolean
  /** Null while Orca keeps it hidden: it must be imported before it can be pinned. */
  worktree: Worktree | null
}

function labelOf(branch: string, fallback: string): string {
  return branch.replace(/^refs\/heads\//, '') || fallback
}

/** Every checkout of the project: Orca's rows plus the external ones its visibility setting hides. */
export function listProjectWorktrees(
  stored: readonly Worktree[],
  detected: DetectedWorktreeListResult | undefined
): ProjectWorktreeEntry[] {
  const rows = stored.filter((w) => !w.isArchived)
  const known: ProjectWorktreeEntry[] = rows.map((w) => ({
    path: w.path,
    label: labelOf(w.branch, w.displayName),
    shown: w.isMainWorktree || w.isPinned,
    isMain: w.isMainWorktree,
    worktree: w
  }))
  const hidden: ProjectWorktreeEntry[] = getHiddenImportableExternalWorktrees(detected)
    .filter((d) => !rows.some((w) => areExternalWorktreeInboxPathsEqual(w.path, d.path)))
    .map((d) => ({
      path: d.path,
      label: labelOf(d.branch, d.displayName),
      shown: false,
      isMain: false,
      worktree: null
    }))
  const others = [...known.filter((e) => !e.isMain), ...hidden].sort((a, b) =>
    a.label.localeCompare(b.label)
  )
  return [...known.filter((e) => e.isMain), ...others]
}
