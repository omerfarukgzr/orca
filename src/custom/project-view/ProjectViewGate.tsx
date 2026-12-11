import React, { useMemo } from 'react'
import { ChevronDown, ChevronRight, Globe, GitBranch, SquareTerminal } from 'lucide-react'
import { useAppStore } from '@/store/index'
import { cn } from '@/lib/class-names'
import { useLiveTabLabel } from '@/store/keyed-subscriptions/use-keyed-store-hooks'
import { resolveUnifiedTabLabel } from '../../shared/workspace-layout/tab-groups/tab-title-resolution'
import type { Tab } from '../../shared/workspace-layout/tab-groups/tab-types'
import {
  buildProjectEntries,
  isProjectViewEnabled,
  orderedTerminalTabs,
  type ProjectEntry
} from './project-view-model'
import { installProjectViewHotkey, openProjectWorktree } from './project-view-actions'

installProjectViewHotkey()

/** Shows the project list in place of Orca's worktree list while the setting is on. */
export function ProjectViewGate({ children }: { children: React.ReactNode }): React.JSX.Element {
  const enabled = useAppStore((s) => isProjectViewEnabled(s.settings))
  return enabled ? <ProjectViewList /> : <>{children}</>
}

function ProjectViewList(): React.JSX.Element {
  const repos = useAppStore((s) => s.repos)
  const worktreesByRepo = useAppStore((s) => s.worktreesByRepo)
  const projects = useMemo(
    () => buildProjectEntries(repos, worktreesByRepo),
    [repos, worktreesByRepo]
  )
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-1.5 py-1 scrollbar-sleek">
      {projects.map((project) => (
        <ProjectRow key={project.repoId} project={project} />
      ))}
    </div>
  )
}

function ProjectRow({ project }: { project: ProjectEntry }): React.JSX.Element {
  const activeWorktreeId = useAppStore((s) => s.activeWorktreeId)
  const [expanded, setExpanded] = React.useState(true)
  const worktreeIds = [project.mainWorktreeId, ...project.sideWorktrees.map((w) => w.id)]
  const active = activeWorktreeId != null && worktreeIds.includes(activeWorktreeId)
  const Chevron = expanded ? ChevronDown : ChevronRight
  return (
    <div className="mb-0.5">
      <div
        role="button"
        tabIndex={0}
        className={cn(
          'flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-1.5 text-[13px] text-worktree-sidebar-foreground hover:bg-worktree-sidebar-accent',
          active && activeWorktreeId === project.mainWorktreeId && 'bg-worktree-sidebar-accent'
        )}
        onClick={() => {
          if (project.mainWorktreeId) {
            void openProjectWorktree(project.mainWorktreeId)
          }
        }}
      >
        <span
          className="flex size-4 items-center justify-center text-muted-foreground"
          onClick={(e) => {
            e.stopPropagation()
            setExpanded((v) => !v)
          }}
        >
          <Chevron className="size-3" />
        </span>
        <span
          className="size-2 shrink-0 rounded-full"
          style={{ backgroundColor: project.color ?? 'var(--muted-foreground)' }}
        />
        <span className={cn('min-w-0 flex-1 truncate', active && 'font-medium')}>
          {project.name}
        </span>
      </div>
      {expanded && project.mainWorktreeId ? (
        <WorktreeTabs worktreeId={project.mainWorktreeId} depth={1} />
      ) : null}
      {expanded
        ? project.sideWorktrees.map((side) => (
            <div key={side.id}>
              <div
                role="button"
                tabIndex={0}
                className={cn(
                  'ml-5 flex h-6 cursor-pointer items-center gap-1.5 rounded-md px-1.5 text-[12px] text-muted-foreground hover:bg-worktree-sidebar-accent',
                  activeWorktreeId === side.id &&
                    'bg-worktree-sidebar-accent text-worktree-sidebar-foreground'
                )}
                onClick={() => void openProjectWorktree(side.id)}
              >
                <GitBranch className="size-3 shrink-0" />
                <span className="min-w-0 truncate">{side.name}</span>
              </div>
              <WorktreeTabs worktreeId={side.id} depth={2} />
            </div>
          ))
        : null}
    </div>
  )
}

function WorktreeTabs({
  worktreeId,
  depth
}: {
  worktreeId: string
  depth: number
}): React.JSX.Element | null {
  const tabs = useAppStore((s) => s.unifiedTabsByWorktree[worktreeId])
  const groups = useAppStore((s) => s.groupsByWorktree[worktreeId])
  const activeGroupId = useAppStore((s) => s.activeGroupIdByWorktree[worktreeId])
  const isActiveWorktree = useAppStore((s) => s.activeWorktreeId === worktreeId)
  const frontType = useAppStore((s) => s.activeTabType)
  const activeTerminalId = useAppStore((s) => s.activeTabId)
  const terminals = useMemo(() => orderedTerminalTabs(tabs, groups), [tabs, groups])
  const activeUnifiedId = groups?.find((g) => g.id === activeGroupId)?.activeTabId ?? null
  const browserActive = isActiveWorktree && frontType === 'browser'
  const isFront = (tab: Tab): boolean =>
    isActiveWorktree &&
    (frontType === 'terminal'
      ? tab.entityId === activeTerminalId
      : frontType === 'agent-session' && tab.id === activeUnifiedId)
  if (terminals.length === 0 && !browserActive) {
    return null
  }
  return (
    <div className={depth === 1 ? 'ml-5' : 'ml-9'}>
      {terminals.map((tab) => (
        <TerminalRow key={tab.id} tab={tab} worktreeId={worktreeId} active={isFront(tab)} />
      ))}
      {browserActive ? (
        <div className="flex h-6 items-center gap-1.5 rounded-md bg-worktree-sidebar-accent px-1.5 text-[12px] text-worktree-sidebar-foreground">
          <Globe className="size-3 shrink-0" />
          <span className="truncate">Tarayıcı</span>
        </div>
      ) : null}
    </div>
  )
}

function TerminalRow({
  tab,
  worktreeId,
  active
}: {
  tab: Tab
  worktreeId: string
  active: boolean
}): React.JSX.Element {
  const generatedTitlesEnabled = useAppStore((s) => s.settings?.tabAutoGenerateTitle === true)
  const label = useLiveTabLabel(
    tab.id,
    resolveUnifiedTabLabel(tab, generatedTitlesEnabled, 'Terminal')
  )
  return (
    <div
      role="button"
      tabIndex={0}
      className={cn(
        'flex h-6 cursor-pointer items-center gap-1.5 rounded-md px-1.5 text-[12px] text-muted-foreground hover:bg-worktree-sidebar-accent',
        active && 'bg-worktree-sidebar-accent text-worktree-sidebar-foreground'
      )}
      onClick={() => void openProjectWorktree(worktreeId, tab.id)}
    >
      <SquareTerminal className="size-3 shrink-0" />
      <span className="min-w-0 truncate">{label}</span>
    </div>
  )
}
