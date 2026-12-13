import type React from 'react'
import { useAppStore } from '@/store/index'
import { submitFolderWorkspaceCreate } from '@/components/sidebar/workspace-creation/folder/folder-workspace-composer-submit'
import { activateAndRevealWorktree } from '@/lib/workspace/activation/worktree-activation'
import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import type { ProjectGroup } from '../../shared/project/groups/project-group-types'
import type { Repo } from '../../shared/repository/repo-types'
import type { Worktree } from '../../shared/worktree/types'
import { isCustomFeatureEnabled } from '../features'
import { launchClaudeTab } from './tab-plus-cmd-click'

/** ⌘ basılı sol tık ve özellik açık mı. */
export function isProjectPlusCmdClick(event: React.MouseEvent): boolean {
  return (
    event.metaKey &&
    event.button === 0 &&
    isCustomFeatureEnabled('cmd-click-plus', useAppStore.getState().settings)
  )
}

/**
 * Klasör projesinde ⌘+tık: form açılmadan, formun varsayılan adıyla yeni çalışma alanı
 * açılır ve içinde Claude başlar. Uzak (bağlantılı) grupta false döner, çağıran formu açar.
 */
export function createFolderWorkspaceWithClaude(projectGroup: ProjectGroup): boolean {
  if (!projectGroup.parentPath || projectGroup.connectionId) {
    return false
  }
  const state = useAppStore.getState()
  const settings = state.settings
  void submitFolderWorkspaceCreate({
    projectGroup,
    name: '',
    lastAutoName: '',
    linkedWorkItem: null,
    note: '',
    quickAgent: 'claude',
    autoRenameBranchFromWork: settings?.autoRenameBranchFromWork,
    settings: settings ?? undefined,
    agentCmdOverrides: settings?.agentCmdOverrides,
    terminalWindowsShell: settings?.terminalWindowsShell,
    isRemote: false,
    launchSource: 'new_workspace_composer',
    runtimeEnvironmentId: null,
    createFolderWorkspace: (input) =>
      useAppStore.getState().createFolderWorkspace(input, { runtimeEnvironmentId: null }),
    onOpenChange: () => {}
  })
  return true
}

/**
 * Git projesinde ⌘+tık: yeni worktree açılmaz; projenin ana checkout'u (main) öne gelir
 * ve orada yeni Claude sekmesi açılır. Ana checkout yoksa false döner, çağıran formu açar.
 */
export function openClaudeInRepoMainCheckout(repo: Repo): boolean {
  const byRepo = selectWorktreesByRepo(useAppStore.getState()) as
    | Record<string, readonly Worktree[] | undefined>
    | undefined
  const main = byRepo?.[repo.id]?.find((worktree) => worktree.isMainWorktree)
  if (!main) {
    return false
  }
  activateAndRevealWorktree(main.id)
  launchClaudeTab(main.id)
  return true
}
