import React, { useMemo } from 'react'
import { Ellipsis, GitBranch, Moon } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { useAppStore } from '@/store/index'
import type { AppState } from '@/store/types'
import { useTranslate } from '@/i18n/use-translate'
import { HoverCard, HoverCardContent, HoverCardTrigger } from '@/components/ui/hover-card'
import WorktreeContextMenu from '@/components/sidebar/workspace-actions/context-menu/WorktreeContextMenu'
import { useIsSleepingWorktree } from '@/components/sidebar/workspace-actions/sleep/use-worktree-sleep-state'
import {
  WorktreeCardPortsDetails,
  WorktreeCardPortsTrigger
} from '@/components/sidebar/workspace-card/details/WorktreeCardPorts'
import { ProjectHeaderHostTooltip } from '@/components/sidebar/worktree-list/rows/ProjectHeaderHostLabel'
import { isRepoHeaderActionTarget } from '@/components/sidebar/worktree-list/drag/project-header-drag-contract'
import { activateWorktreeFromSidebar } from '@/lib/workspace/activation/sidebar-worktree-activation'
import {
  getWorkspacePortsByWorktreeId,
  workspacePortTargetForWorktree
} from '@/lib/workspace-ports/workspace-port-groups'
import { workspacePortScanKeyForTarget } from '@/lib/workspace-ports/workspace-port-scan-requests'
import { runSleepWorktrees } from '@/components/sidebar/workspace-actions/sleep/sleep-worktree-flow'
import { cn } from '@/lib/class-names'
import type { Repo } from '../../shared/repository/repo-types'
import type { Worktree } from '../../shared/worktree/types'
import { isProjectViewEnabled, isTerminalLike } from './project-view-model'
import { projectGroupIds } from './project-groups'
import { ProjectSeparator } from './ProjectSeparator'

/** The project header stands for its main checkout, as Orca's own row for it would. */
export function selectMainWorktree(state: AppState, repoId: string): Worktree | null {
  const worktrees = (state.worktreesByRepo[repoId] ?? []).filter((w) => !w.isArchived)
  return worktrees.find((w) => w.isMainWorktree) ?? worktrees[0] ?? null
}

export { projectGroupIds }

function projectIsEmpty(state: AppState, repoId: string): boolean {
  const { loose, pinned } = projectGroupIds(state, repoId)
  return (
    pinned.length === 0 &&
    !loose.some((id) =>
      (state.unifiedTabsByWorktree[id] ?? []).some(
        (tab) => isTerminalLike(tab) || tab.contentType === 'browser'
      )
    )
  )
}

/** SectionHeader hook: Orca's host tooltip, inside the main worktree's menu when listed by project. */
export function ProjectHeaderTooltip({
  repo,
  ...tooltip
}: { repo: Repo | undefined } & React.ComponentProps<
  typeof ProjectHeaderHostTooltip
>): React.JSX.Element {
  return (
    <>
      <ProjectSeparator />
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
  return (
    <div
      data-worktree-sleeping-dim={sleeping ? '' : undefined}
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

/** Orca's row marks for the project's loose checkouts: live ports (with their hover list) and sleep. */
export function ProjectHeaderMarks({ repoId }: { repoId: string }): React.JSX.Element | null {
  const enabled = useAppStore((s) => isProjectViewEnabled(s.settings))
  const main = useAppStore((s) => (enabled ? selectMainWorktree(s, repoId) : null))
  const loose = useAppStore(useShallow((s) => projectGroupIds(s, repoId).loose))
  return main ? <Marks ids={loose} main={main} /> : null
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
  // The loose checkouts share the main checkout's host, so its port scan holds theirs.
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

const HEADER_BUTTON =
  'flex size-[18px] items-center justify-center rounded text-muted-foreground hover:bg-worktree-sidebar-accent hover:text-foreground'

/** A pinned worktree's group title: branch + name, Orca's sleep/ports marks and its row menu. */
export function PinnedWorktreeHeader({
  worktreeId
}: {
  worktreeId: string
}): React.JSX.Element | null {
  const t = useTranslate()
  const worktree = useAppStore((s) =>
    Object.values(s.worktreesByRepo)
      .flat()
      .find((w) => w.id === worktreeId)
  )
  const sleeping = useIsSleepingWorktree(worktreeId)
  const ids = useMemo(() => [worktreeId], [worktreeId])
  if (!worktree) {
    return null
  }
  const sleepLabel = t('auto.components.sidebar.workspaceBatchActionLabels.sleep', 'Sleep')
  return (
    <WorktreeContextMenu worktree={worktree}>
      <div
        className="group/pv-head flex h-[var(--pv-row-h,26px)] min-w-0 items-center gap-1.5 px-1 text-[length:var(--pv-row-text,13px)] text-muted-foreground"
        data-worktree-sleeping-dim={sleeping ? '' : undefined}
      >
        <GitBranch className="size-3 shrink-0" aria-hidden="true" />
        <button
          type="button"
          className="min-w-0 flex-1 truncate text-left"
          // A sleeping group wakes the way Orca wakes a row: by opening it.
          onClick={() => void activateWorktreeFromSidebar(worktreeId)}
        >
          {worktree.displayName}
        </button>
        <PortsMark ids={ids} main={worktree} />
        {sleeping ? <SleepingMark /> : null}
        <div className="flex gap-0.5 opacity-0 group-hover/pv-head:opacity-100">
          {sleeping ? null : (
            <button
              type="button"
              aria-label={sleepLabel}
              title={sleepLabel}
              className={HEADER_BUTTON}
              onClick={() => void runSleepWorktrees([worktreeId])}
            >
              <Moon className="size-[11px]" />
            </button>
          )}
          <button
            type="button"
            aria-label="Worktree işlemleri"
            className={cn(HEADER_BUTTON)}
            // Opens Orca's own row menu at the button, as a right-click there would.
            onClick={(event) => {
              const box = event.currentTarget.getBoundingClientRect()
              event.currentTarget.dispatchEvent(
                new MouseEvent('contextmenu', {
                  bubbles: true,
                  cancelable: true,
                  clientX: box.left,
                  clientY: box.bottom
                })
              )
            }}
          >
            <Ellipsis className="size-3" />
          </button>
        </div>
      </div>
    </WorktreeContextMenu>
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
