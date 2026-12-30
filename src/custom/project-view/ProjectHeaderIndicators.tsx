import React from 'react'
import { useAppStore } from '@/store/index'
import { RepoScanUnavailableIndicator } from '@/components/sidebar/worktree-list/rows/RepoScanUnavailableIndicator'
import type { Repo } from '../../shared/repository/repo-types'
import { rowFacts } from '../host-menu/row-facts'
import { useMenuSources } from '../host-menu/use-row-facts'
import { speaksInTab, useSpeakingSpot } from '../speaking-tab/speaking-live'
import { SpeakingMark } from '../speaking-tab/SpeakingMark'
import { isProjectViewEnabled } from './project-view-model'
import { useProjectFolded } from './project-view-rows'
import { projectWorktreeIds } from './project-groups'
import { ProjectHeaderMarks } from './ProjectHeaderShell'

/** SectionHeader hook: Orca's own repo indicator, then the speaker and the unread dot a folded project carries. */
export function ProjectHeaderIndicators({
  repo,
  headerHostId
}: {
  repo: Repo
  headerHostId?: string
}): React.JSX.Element {
  const enabled = useAppStore((s) => isProjectViewEnabled(s.settings))
  return (
    <>
      <RepoScanUnavailableIndicator repo={repo} headerHostId={headerHostId} />
      {enabled ? <ProjectHeaderMarks repoId={repo.id} /> : null}
      {enabled ? <FoldedProjectSpeaking repoId={repo.id} /> : null}
      {enabled ? <FoldedProjectUnread repoId={repo.id} /> : null}
    </>
  )
}

function FoldedProjectSpeaking({ repoId }: { repoId: string }): React.JSX.Element | null {
  const folded = useProjectFolded(repoId)
  const spot = useSpeakingSpot()
  const speaks = useAppStore(
    (s) =>
      spot !== null &&
      projectWorktreeIds(s, repoId).some((id) =>
        (s.unifiedTabsByWorktree[id] ?? []).some((tab) => speaksInTab(spot, tab.entityId))
      )
  )
  return folded && speaks ? <SpeakingMark /> : null
}

function FoldedProjectUnread({ repoId }: { repoId: string }): React.JSX.Element | null {
  const folded = useProjectFolded(repoId)
  useMenuSources()
  const unread = useAppStore((s) => {
    const ids = projectWorktreeIds(s, repoId)
    const worktrees = s.worktreesByRepo[repoId] ?? []
    return (
      worktrees.some((w) => ids.includes(w.id) && w.isUnread) ||
      ids.some((id) =>
        (s.unifiedTabsByWorktree[id] ?? []).some((tab) => {
          const { waiting, newHandoff } = rowFacts(s, id, tab)
          return waiting && !newHandoff
        })
      )
    )
  })
  return folded && unread ? (
    <span aria-label="Okunmamış" className="size-1.5 shrink-0 rounded-full bg-unread" />
  ) : null
}
