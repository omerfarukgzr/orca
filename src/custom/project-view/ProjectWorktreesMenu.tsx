import React, { useMemo } from 'react'
import { GitBranch } from 'lucide-react'
import { toast } from 'sonner'
import { useAppStore } from '@/store/index'
import {
  DropdownMenuCheckboxItem,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger
} from '@/components/ui/dropdown-menu'
import { importNewExternalWorktreeInboxPaths } from '@/components/sidebar/worktree-list/listing/new-external-worktrees-inbox-actions'
import { selectDetectedWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import type { Repo } from '../../shared/repository/repo-types'
import { isGitRepoKind } from '../../shared/repository/repo-kind'
import { getRepoExecutionHostId } from '../../shared/execution-host/execution-host'
import { areExternalWorktreeInboxPathsEqual } from '../../shared/worktree/visibility/external-worktree-inbox'
import { isProjectViewEnabled } from './project-view-model'
import { listProjectWorktrees, type ProjectWorktreeEntry } from './project-worktrees-model'

function refresh(repo: Repo): Promise<boolean> {
  return useAppStore.getState().fetchWorktrees(repo.id, {
    requireAuthoritative: true,
    executionHostId: getRepoExecutionHostId(repo)
  })
}

/** Show = Orca's Sabitle (importing a hidden external worktree first); hide = unpin, nothing else. */
async function setShown(repo: Repo, entry: ProjectWorktreeEntry, shown: boolean): Promise<void> {
  const store = useAppStore.getState()
  let worktree = entry.worktree
  if (!worktree) {
    const outcome: { error: string | null } = { error: null }
    await importNewExternalWorktreeInboxPaths({
      projectId: repo.id,
      repo,
      worktreePaths: [entry.path],
      setInboxState: (_id, state) => {
        outcome.error = state?.error ?? null
      },
      updateRepo: (id, updates) =>
        store.updateRepo(id, updates, { hostId: getRepoExecutionHostId(repo) }),
      fetchWorktrees: () => refresh(repo)
    })
    worktree =
      (useAppStore.getState().worktreesByRepo[repo.id] ?? []).find((w) =>
        areExternalWorktreeInboxPathsEqual(w.path, entry.path)
      ) ?? null
    if (outcome.error || !worktree) {
      toast.error(outcome.error ?? `${entry.label} gösterilemedi.`)
      return
    }
  }
  store.setWorktreesPinnedAndReveal([worktree], shown)
}

/** Project ⋯ menu hook: every worktree of the project, ticked when it stands apart in the sidebar. */
export function ProjectWorktreesMenuSub({ repo }: { repo: Repo }): React.JSX.Element | null {
  const enabled = useAppStore((s) => isProjectViewEnabled(s.settings))
  const stored = useAppStore((s) => s.worktreesByRepo[repo.id])
  const detected = useAppStore((s) => selectDetectedWorktreesByRepo(s)[repo.id])
  const entries = useMemo(() => listProjectWorktrees(stored ?? [], detected), [stored, detected])
  if (!enabled || !isGitRepoKind(repo)) {
    return null
  }
  const others = entries.filter((e) => !e.isMain)
  return (
    <DropdownMenuSub onOpenChange={(open) => open && void refresh(repo)}>
      <DropdownMenuSubTrigger>
        <GitBranch className="size-3.5" />
        Worktree&apos;ler
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="max-h-80 overflow-y-auto">
        {entries
          .filter((e) => e.isMain)
          .map((e) => (
            <DropdownMenuCheckboxItem key={e.path} checked disabled title={e.path}>
              <span className="max-w-56 truncate">{e.label}</span>
            </DropdownMenuCheckboxItem>
          ))}
        {others.map((e) => (
          <DropdownMenuCheckboxItem
            key={e.path}
            checked={e.shown}
            title={e.path}
            onSelect={() => void setShown(repo, e, !e.shown)}
          >
            <span className="max-w-56 truncate">{e.label}</span>
          </DropdownMenuCheckboxItem>
        ))}
        {others.length === 0 ? (
          <DropdownMenuItem disabled>Başka worktree yok</DropdownMenuItem>
        ) : null}
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  )
}
