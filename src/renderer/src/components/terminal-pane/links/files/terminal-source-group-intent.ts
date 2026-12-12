import { useAppStore } from '@/store/index'
import { captureEditorOpenLinkIntent } from '@/store/slices/editor/tabs/editor-open-target-group'
import type { EditorOpenLinkIntent } from '@/store/slices/editor/types/editor-open-link-intent'
import type { ExecutionHostId } from '../../../../../../shared/execution-host/execution-host'
import { isExplicitEditorScopeKept } from './terminal-file-link-editor-open'

type SourceGroupDeps = {
  preferSourceGroup?: boolean
  worktreeId: string
  sourceTabId?: string | null
}

/**
 * Cmd+click opens a file as a new tab in the terminal's own group. The group is captured at
 * activation; when the file lands outside that scope the usual placement decides, never a refusal.
 */
export function sourceGroupIntentPicker(
  deps: SourceGroupDeps,
  explicitGroupRequest: boolean,
  fallback: EditorOpenLinkIntent | null
): (
  worktreeId: string,
  executionHostId: ExecutionHostId,
  clientLocal: boolean
) => EditorOpenLinkIntent | null {
  const preferred =
    deps.preferSourceGroup === true && !explicitGroupRequest
      ? captureEditorOpenLinkIntent(useAppStore.getState(), deps.worktreeId, deps.sourceTabId, {
          explicitSourceGroup: true
        })
      : null
  return (worktreeId, executionHostId, clientLocal) =>
    preferred && isExplicitEditorScopeKept(preferred, worktreeId, executionHostId, clientLocal)
      ? preferred
      : fallback
}
