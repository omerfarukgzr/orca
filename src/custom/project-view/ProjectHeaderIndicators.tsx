import React, { useSyncExternalStore } from 'react'
import { useAppStore } from '@/store/index'
import { RepoScanUnavailableIndicator } from '@/components/sidebar/worktree-list/rows/RepoScanUnavailableIndicator'
import type { Repo } from '../../shared/repository/repo-types'
import { getHostSeenPages, subscribeHostSeenPages } from '../host-pages/host-pages'
import { isBrowser, isProjectViewEnabled, isUnreadPage } from './project-view-model'
import { useProjectFolded } from './project-view-rows'
import { ProjectHeaderMarks, projectGroupIds } from './ProjectHeaderShell'

/** SectionHeader hook: Orca's own repo indicator, then the unread dot a folded project carries. */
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
      {enabled ? <FoldedProjectUnread repoId={repo.id} /> : null}
    </>
  )
}

function FoldedProjectUnread({ repoId }: { repoId: string }): React.JSX.Element | null {
  const folded = useProjectFolded(repoId)
  const hostSeen = useSyncExternalStore(subscribeHostSeenPages, getHostSeenPages)
  const unread = useAppStore((s) => {
    const { loose, pinned } = projectGroupIds(s, repoId)
    const ids = [...loose, ...pinned]
    const seen = (worktreeId: string, tabId: string): boolean => {
      const page = s.browserTabsByWorktree[worktreeId]?.find((entry) => entry.id === tabId)
      return hostSeen.has(page?.activePageId ?? tabId)
    }
    const worktrees = s.worktreesByRepo[repoId] ?? []
    return (
      worktrees.some((w) => ids.includes(w.id) && w.isUnread) ||
      ids.some((id) =>
        (s.unifiedTabsByWorktree[id] ?? []).some(
          (tab) =>
            (tab.contentType === 'terminal' && s.unreadTerminalTabs[tab.entityId]) ||
            (isBrowser(tab) && isUnreadPage(tab, seen(id, tab.entityId)))
        )
      )
    )
  })
  return folded && unread ? (
    <span aria-label="Okunmamış" className="size-1.5 shrink-0 rounded-full bg-unread" />
  ) : null
}
