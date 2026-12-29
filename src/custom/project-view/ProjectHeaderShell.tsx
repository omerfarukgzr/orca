import React, { useMemo } from 'react'
import { Moon } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { useAppStore } from '@/store/index'
import type { AppState } from '@/store/types'
import { useTranslate } from '@/i18n/use-translate'
import { HoverCard, HoverCardContent, HoverCardTrigger } from '@/components/ui/hover-card'
import WorktreeContextMenu from '@/components/sidebar/workspace-actions/context-menu/WorktreeContextMenu'
import { useIsSleepingWorktree } from '@/lib/workspace/sleep/use-worktree-sleep-state'
import {
  WorktreeCardPortsDetails,
  WorktreeCardPortsTrigger
} from '@/components/sidebar/workspace-card/details/WorktreeCardPorts'
import { ProjectHeaderHostTooltip } from '@/components/sidebar/worktree-list/rows/ProjectHeaderHostLabel'
import type { ProjectHeaderHostContext } from '../../renderer/src/components/sidebar/worktree-list/rows/project-header-host-context'
import { isRepoHeaderActionTarget } from '@/components/sidebar/worktree-list/drag/project-header-drag-contract'
import { activateWorktreeFromSidebar } from '@/lib/workspace/activation/sidebar-worktree-activation'
import {
  getWorkspacePortsByWorktreeId,
  workspacePortTargetForWorktree
} from '@/lib/workspace-ports/workspace-port-groups'
import { workspacePortScanKeyForTarget } from '@/lib/workspace-ports/workspace-port-scan-requests'
import type { Repo } from '../../shared/repository/repo-types'
import type { Worktree } from '../../shared/worktree/types'
import { isProjectViewEnabled, isTerminalLike, pagesInFront } from './project-view-model'
import { projectWorktreeIds } from './project-groups'
import { useProjectFolded } from './project-view-rows'

/** The project header stands for its main checkout, as Orca's own row for it would. */
export function selectMainWorktree(state: AppState, repoId: string): Worktree | null {
  const worktrees = (state.worktreesByRepo[repoId] ?? []).filter((w) => !w.isArchived)
  return worktrees.find((w) => w.isMainWorktree) ?? worktrees[0] ?? null
}

function projectIsEmpty(state: AppState, repoId: string): boolean {
  return !projectWorktreeIds(state, repoId).some((id) =>
    (state.unifiedTabsByWorktree[id] ?? []).some(
      (tab) => isTerminalLike(tab) || tab.contentType === 'browser'
    )
  )
}

/** SectionHeader hook: Orca's host tooltip, inside the main worktree's menu when listed by project. */
export function ProjectHeaderTooltip({
  repo,
  startsHost,
  ...tooltip
}: {
  repo: Repo | undefined
  startsHost: boolean
  context: ProjectHeaderHostContext | undefined
  label: string
  children: React.JSX.Element
}): React.JSX.Element {
  const enabled = useAppStore((s) => isProjectViewEnabled(s.settings))
  return (
    <>
      {/* Room between projects, in the header rows that carry Orca's inter-group spacer (`pt-1`). */}
      {enabled ? (
        <div aria-hidden className="hidden [.pt-1>&]:block">
          {startsHost ? (
            <div data-pv-host-line className="mt-1 h-px bg-worktree-sidebar-section-divider" />
          ) : null}
          <div className={startsHost ? 'h-2' : 'h-[5px]'} />
        </div>
      ) : null}
      <ProjectHeaderShell repo={repo}>
        <ProjectHeaderHostTooltip {...tooltip} />
      </ProjectHeaderShell>
    </>
  )
}

/** With the project view on, right-click on a project header opens its main worktree's menu, so
 * Orca's own project-header menu (RepoHeaderMenuScope) stands aside for that repo. */
export function orcaHeaderMenuRepo(repo: Repo | undefined | null): Repo | null {
  const state = useAppStore.getState()
  if (!repo || (isProjectViewEnabled(state.settings) && selectMainWorktree(state, repo.id))) {
    return null
  }
  return repo
}

/** The header carries its main worktree's context menu and sleep dimming. */
function ProjectHeaderShell({
  repo,
  children
}: {
  repo: Repo | undefined
  children: React.JSX.Element
}): React.JSX.Element {
  const enabled = useAppStore((s) => isProjectViewEnabled(s.settings))
  const main = useAppStore((s) => (enabled && repo ? selectMainWorktree(s, repo.id) : null))
  if (!main || !repo) {
    return children
  }
  return (
    <WorktreeContextMenu worktree={main}>
      <MainWorktreeHeader worktree={main} repoId={repo.id}>
        {children}
      </MainWorktreeHeader>
    </WorktreeContextMenu>
  )
}

function MainWorktreeHeader({
  worktree,
  repoId,
  children
}: {
  worktree: Worktree
  repoId: string
  children: React.ReactNode
}): React.JSX.Element {
  const sleeping = useIsSleepingWorktree(worktree.id)
  const active = useAppStore(
    (s) => s.activeWorktreeId !== null && projectWorktreeIds(s, repoId).includes(s.activeWorktreeId)
  )
  const empty = useAppStore((s) => projectIsEmpty(s, repoId))
  const folded = useProjectFolded(repoId)
  const pagesFront = useAppStore((s) => pagesInFront(s, projectWorktreeIds(s, repoId)))
  return (
    <div
      data-worktree-sleeping-dim={sleeping ? '' : undefined}
      // The active project's surface: closed at the bottom when no card carries it on.
      data-pv-head={active ? (folded || empty ? 'alone' : 'open') : ''}
      data-pv-front={pagesFront ? 'pages' : undefined}
      // An empty project has nothing to fold; a click opens it the way Orca opens a workspace row.
      onClickCapture={(event) => {
        if (
          isRepoHeaderActionTarget(event.target, event.currentTarget) ||
          !projectIsEmpty(useAppStore.getState(), repoId)
        ) {
          return
        }
        event.stopPropagation()
        void activateWorktreeFromSidebar(worktree.id)
      }}
    >
      {children}
    </div>
  )
}

/** Orca's row marks for the project's checkouts: live ports (with their hover list) and sleep. */
export function ProjectHeaderMarks({ repoId }: { repoId: string }): React.JSX.Element | null {
  const enabled = useAppStore((s) => isProjectViewEnabled(s.settings))
  const main = useAppStore((s) => (enabled ? selectMainWorktree(s, repoId) : null))
  const ids = useAppStore(useShallow((s) => projectWorktreeIds(s, repoId)))
  return main ? <Marks ids={ids} main={main} /> : null
}

function Marks({ ids, main }: { ids: readonly string[]; main: Worktree }): React.JSX.Element {
  const sleeping = useIsSleepingWorktree(main.id)
  return (
    <>
      <PortsMark ids={ids} main={main} />
      {sleeping ? <SleepingMark /> : null}
    </>
  )
}

function PortsMark({
  ids,
  main
}: {
  ids: readonly string[]
  main: Worktree
}): React.JSX.Element | null {
  const repo = useAppStore((s) => s.repos.find((r) => r.id === main.repoId))
  // The checkouts share the main checkout's host, so its port scan holds theirs.
  const runtimeTarget = workspacePortTargetForWorktree(main, repo)
  const scan = useAppStore((s) =>
    runtimeTarget
      ? s.workspacePortScansByKey[workspacePortScanKeyForTarget(runtimeTarget)]
      : undefined
  )
  const ports = useMemo(() => {
    if (!scan) {
      return []
    }
    const byWorktree = getWorkspacePortsByWorktreeId(scan)
    return ids.flatMap((id) => byWorktree.get(id) ?? [])
  }, [scan, ids])
  if (ports.length === 0) {
    return null
  }
  return (
    <HoverCard openDelay={250} closeDelay={120}>
      <HoverCardTrigger asChild>
        <span data-repo-header-action="" className="inline-flex">
          <WorktreeCardPortsTrigger ports={ports} />
        </span>
      </HoverCardTrigger>
      <HoverCardContent
        side="right"
        align="start"
        sideOffset={8}
        variant="workspace-details"
        onClick={(event) => event.stopPropagation()}
      >
        <WorktreeCardPortsDetails ports={ports} runtimeTarget={runtimeTarget} />
      </HoverCardContent>
    </HoverCard>
  )
}

function SleepingMark(): React.JSX.Element {
  const t = useTranslate()
  const label = t('auto.components.sidebar.WorktreeCardStatusSlot.sleeping', 'Sleeping')
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className="inline-flex size-3.5 shrink-0 items-center justify-center"
    >
      <Moon className="size-3 text-muted-foreground" aria-hidden="true" />
    </span>
  )
}

/** A worktree's rows: right-click opens Orca's menu for that worktree; asleep, they dim as Orca's rows do. */
export function WorktreeRows({
  worktreeId,
  children
}: {
  worktreeId: string
  children: React.ReactNode
}): React.JSX.Element {
  const worktree = useAppStore((s) =>
    Object.values(s.worktreesByRepo)
      .flat()
      .find((w) => w.id === worktreeId)
  )
  const sleeping = useIsSleepingWorktree(worktreeId)
  const rows = (
    <div className="flex flex-col gap-px" data-worktree-sleeping-dim={sleeping ? '' : undefined}>
      {children}
    </div>
  )
  return worktree ? <WorktreeContextMenu worktree={worktree}>{rows}</WorktreeContextMenu> : rows
}
