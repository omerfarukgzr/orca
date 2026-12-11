import { basename } from 'node:path'
import {
  getRepoExecutionHostId,
  parseExecutionHostId,
  type ExecutionHostId
} from '../../shared/execution-host/execution-host'
import { getRepoIdFromWorktreeId } from '../../shared/worktree/id'
import { readAllWorktreeMetaForHost } from '../../main/persistence/host-qualified-worktree-meta'
import {
  runtimeVisibleFolderWorkspaces,
  runtimeVisibleRepos
} from '../../main/runtime/workspaces/catalog/runtime-visible-catalog'
import type { countUnreadWorkspaces } from '../../main/runtime/workspaces/metadata/unread-workspace-count'

type UnreadStore = NonNullable<Parameters<typeof countUnreadWorkspaces>[0]>

export type UnreadWorkspace = {
  id: string
  name: string
  repo: string
  repoId: string | null
  lastActivityAt: number
}

// Same scope as Orca's sidebar dots (unread-workspace-count.ts): this host's own, unarchived workspaces.
function isOwnHost(hostId: ExecutionHostId): boolean {
  return parseExecutionHostId(hostId)?.kind !== 'runtime'
}

function worktreePathOf(worktreeId: string): string {
  const separator = worktreeId.indexOf('::')
  return separator === -1 ? worktreeId : worktreeId.slice(separator + 2)
}

export function listUnreadWorkspaces(store: UnreadStore | null): UnreadWorkspace[] {
  if (!store) {
    return []
  }
  const reposByHost = new Map<ExecutionHostId, Map<string, string>>()
  for (const repo of runtimeVisibleRepos(store)) {
    const hostId = getRepoExecutionHostId(repo)
    if (isOwnHost(hostId)) {
      const repos = reposByHost.get(hostId) ?? new Map<string, string>()
      repos.set(repo.id, repo.displayName)
      reposByHost.set(hostId, repos)
    }
  }
  const unread: UnreadWorkspace[] = []
  for (const [hostId, repos] of reposByHost) {
    for (const [worktreeId, meta] of Object.entries(readAllWorktreeMetaForHost(store, hostId))) {
      const repoId = getRepoIdFromWorktreeId(worktreeId)
      const repoName = repos.get(repoId)
      if (meta.isUnread && !meta.isArchived && repoName !== undefined) {
        unread.push({
          id: worktreeId,
          name: meta.displayName?.trim() || basename(worktreePathOf(worktreeId)),
          repo: repoName,
          repoId,
          lastActivityAt: meta.lastActivityAt ?? 0
        })
      }
    }
  }
  for (const folder of runtimeVisibleFolderWorkspaces(store)) {
    if (
      folder.isUnread &&
      !folder.isArchived &&
      (!folder.executionHostId || isOwnHost(folder.executionHostId))
    ) {
      unread.push({
        id: folder.id,
        name: folder.name,
        repo: 'Klasör',
        repoId: null,
        lastActivityAt: folder.lastActivityAt ?? 0
      })
    }
  }
  return unread.sort((a, b) => b.lastActivityAt - a.lastActivityAt)
}
