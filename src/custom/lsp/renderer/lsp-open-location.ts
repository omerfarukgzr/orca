import { useAppStore } from '@/store/index'
import { findWorktreeById } from '@/store/github/refresh/worktree-refresh'
import { detectLanguage } from '../../../shared/editor-language/editor-language-detect'

export type LspTarget = { filePath: string; line: number; column: number; length?: number }

function sourceTab(
  sourcePath: string | null
): { worktreeId: string; runtimeEnvironmentId: string | null } | null {
  const state = useAppStore.getState()
  const tab =
    (sourcePath && state.openFiles.find((file) => file.filePath === sourcePath)) ||
    state.openFiles.find((file) => file.id === state.activeFileId)
  return tab
    ? { worktreeId: tab.worktreeId, runtimeEnvironmentId: tab.runtimeEnvironmentId ?? null }
    : null
}

export function worktreeRootFor(sourcePath: string | null): string | null {
  const owner = sourceTab(sourcePath)
  return owner ? (findWorktreeById(useAppStore.getState(), owner.worktreeId)?.path ?? null) : null
}

/** Opens a definition/usage in an Orca editor tab, like a search hit. Line and column are 1-based. */
export function openLspTarget(target: LspTarget, sourcePath: string | null): boolean {
  const owner = sourceTab(sourcePath)
  if (!owner) {
    return false
  }
  const state = useAppStore.getState()
  const root = findWorktreeById(state, owner.worktreeId)?.path
  const relativePath =
    root && target.filePath.startsWith(`${root}/`)
      ? target.filePath.slice(root.length + 1)
      : target.filePath
  state.openFile(
    {
      filePath: target.filePath,
      relativePath,
      worktreeId: owner.worktreeId,
      runtimeEnvironmentId: owner.runtimeEnvironmentId,
      language: detectLanguage(relativePath),
      mode: 'edit'
    },
    { suppressActiveRuntimeFallback: owner.runtimeEnvironmentId === null }
  )
  state.setPendingEditorReveal(null)
  // Two frames let the tab mount Monaco before the reveal, as search-hit navigation does.
  requestAnimationFrame(() =>
    requestAnimationFrame(() =>
      useAppStore.getState().setPendingEditorReveal({
        filePath: target.filePath,
        line: target.line,
        column: target.column,
        matchLength: target.length ?? 0
      })
    )
  )
  return true
}
