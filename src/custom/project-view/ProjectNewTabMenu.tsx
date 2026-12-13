import React from 'react'
import { GitBranchPlus, Plus } from 'lucide-react'
import { useAppStore } from '@/store/index'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import {
  DropdownMenu,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { TabBarNewTabMenuContent } from '@/components/tab-bar/create-menu/TabBarNewTabMenuContent'
import { useTabBarCreateMenuShell } from '@/components/tab-bar/create-menu/use-tab-bar-create-menu-shell'
import { useTabBarRuntimeModel } from '@/components/tab-bar/model/use-tab-bar-runtime-model'
import { useTabGroupCreationCommands } from '@/components/tab-group/workspace-model/useTabGroupCreationCommands'
import type { TabBarProps } from '@/components/tab-bar/tab-bar-props'
import { REPO_HEADER_ACTION_BUTTON_CLASS } from '@/components/sidebar/worktree-list/rows/repo-header-action-button-class'
import {
  handleRepoHeaderActionPointerDown,
  stopRepoHeaderKeyboardToggle
} from '@/components/sidebar/worktree-list/rows/header-event-guards'
import { getRepoHeaderCreateState } from '@/components/sidebar/worktree-list/rows/repo-header-create-state'
import { useRepoSshGate } from '@/lib/workspace/catalog/use-repo-ssh-gate'
import { activateWorktreeFromSidebar } from '@/lib/workspace/activation/sidebar-worktree-activation'
import {
  RepoHeaderCreateWorkspaceButton,
  RepoHeaderProjectActionsMenu,
  type RepoHeaderRepoButtons
} from '@/components/sidebar/worktree-list/rows/repo-header-project-actions'
import { isCustomFeatureEnabled } from '../features'
import { isProjectViewEnabled } from './project-view-model'
import { selectMainWorktree } from './ProjectHeaderShell'
import {
  isProjectPlusCmdClick,
  openClaudeInWorktree
} from '../cmd-click-plus/project-plus-cmd-click'

/** Project header "+" (SectionHeader hook, in place of Orca's): the tab strip's new-tab menu for the project's main, Orca's worktree create last. */
/** Orca's RepoHeaderRepoButtons (⋯ menu + create) with the project view's + in place of create. */
export function ProjectRepoButtons(
  props: React.ComponentProps<typeof RepoHeaderRepoButtons>
): React.JSX.Element {
  const { repo, hostRepos, label, pinHost, hostLocalized, projectGroups, actions } = props
  return (
    <>
      <RepoHeaderProjectActionsMenu
        repo={repo}
        hostRepos={hostRepos}
        label={label}
        projectGroups={projectGroups}
        actions={actions}
      />
      <ProjectNewTabButton
        key={`${repo.executionHostId ?? 'local'}:${repo.connectionId ?? ''}`}
        repo={repo}
        label={label}
        pinHost={pinHost}
        hostLocalized={hostLocalized}
        onCreateForRepo={actions.onCreateForRepo}
      />
    </>
  )
}

export function ProjectNewTabButton(
  props: React.ComponentProps<typeof RepoHeaderCreateWorkspaceButton>
): React.JSX.Element {
  const { repo, label, pinHost = false, hostLocalized = false, onCreateForRepo } = props
  const enabled = useAppStore(
    (s) => isProjectViewEnabled(s.settings) && isCustomFeatureEnabled('project-new-tab', s.settings)
  )
  const sshGate = useRepoSshGate(repo)
  const { disabled } = getRepoHeaderCreateState({ repo, label, sshGate })
  const mainId = useAppStore((s) => (enabled ? (selectMainWorktree(s, repo.id)?.id ?? null) : null))
  if (!mainId || disabled) {
    return <RepoHeaderCreateWorkspaceButton {...props} />
  }
  return (
    <ProjectNewTabMenu
      worktreeId={mainId}
      label={label}
      onCreateWorktree={() => onCreateForRepo(repo, { pinHost, hostLocalized })}
    />
  )
}

function ProjectNewTabMenu({
  worktreeId,
  label,
  onCreateWorktree
}: {
  worktreeId: string
  label: string
  onCreateWorktree: () => void
}): React.JSX.Element {
  const createMenu = useTabBarCreateMenuShell()
  const groupId = useAppStore(
    (s) => s.activeGroupIdByWorktree[worktreeId] ?? s.groupsByWorktree[worktreeId]?.[0]?.id ?? null
  )
  const followNewTab = useFollowNewTab(worktreeId)
  // A project never opened has no tab group; Orca's root group (no activation) gives the menu a target.
  // Made on hover: making it on open re-renders the header row and closes the menu just opened.
  const ensureGroup = (): void => {
    if (!groupId) {
      useAppStore.getState().ensureWorktreeRootGroup(worktreeId)
    }
  }
  const tooltip = `${label}'de yeni sekme`
  return (
    <DropdownMenu
      modal={false}
      open={createMenu.newTabMenuOpen}
      onOpenChange={(open) => {
        // Opening the menu keeps the current project; a tab created from it brings its project forward.
        followNewTab(open)
        if (open) {
          ensureGroup()
        }
        createMenu.setNewTabMenuOpen(open)
      }}
    >
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              className={REPO_HEADER_ACTION_BUTTON_CLASS}
              data-repo-header-action=""
              aria-label={tooltip}
              onClick={(event) => event.stopPropagation()}
              onKeyDown={stopRepoHeaderKeyboardToggle}
              onPointerDown={(event) => {
                // ⌘+tık: menü açılmaz (Radix pointerdown'da açar), main'de yeni Claude sekmesi açılır.
                if (isProjectPlusCmdClick(event)) {
                  event.preventDefault()
                  event.stopPropagation()
                  openClaudeInWorktree(worktreeId)
                  return
                }
                handleRepoHeaderActionPointerDown(event)
              }}
              onPointerEnter={ensureGroup}
              onFocus={ensureGroup}
            >
              <Plus className="size-3" />
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent side="bottom" sideOffset={6}>
          {tooltip}
        </TooltipContent>
      </Tooltip>
      {createMenu.newTabMenuOpen && groupId ? (
        // The menu is portaled out of the header, but its clicks still bubble through React to the
        // header, which does not see them as its own action and folds the project: stop them here.
        <div
          className="contents"
          onClick={stopToHeader}
          onKeyDown={stopToHeader}
          onPointerDown={stopToHeader}
        >
          <ProjectNewTabMenuContent
            worktreeId={worktreeId}
            groupId={groupId}
            createMenu={createMenu}
            onCreateWorktree={onCreateWorktree}
          />
        </div>
      ) : null}
    </DropdownMenu>
  )
}

// Agent launches can take a moment to add their tab after the menu closes.
const FOLLOW_AFTER_CLOSE_MS = 15_000

/** While armed, the first new tab in the worktree activates it (Orca's own strip never switches project). */
function useFollowNewTab(worktreeId: string): (menuOpen: boolean) => void {
  const stop = React.useRef<(() => void) | null>(null)
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null)
  const disarm = React.useCallback(() => {
    stop.current?.()
    stop.current = null
    if (timer.current) {
      clearTimeout(timer.current)
      timer.current = null
    }
  }, [])
  React.useEffect(() => disarm, [disarm])
  return React.useCallback(
    (menuOpen: boolean) => {
      if (menuOpen) {
        disarm()
        const tabIds = (s: ReturnType<typeof useAppStore.getState>): string[] =>
          (s.unifiedTabsByWorktree[worktreeId] ?? []).map((t) => t.id)
        const known = new Set(tabIds(useAppStore.getState()))
        stop.current = useAppStore.subscribe((s) => {
          if (!tabIds(s).some((id) => !known.has(id))) {
            return
          }
          disarm()
          if (s.activeWorktreeId !== worktreeId) {
            void activateWorktreeFromSidebar(worktreeId)
          }
        })
        return
      }
      if (stop.current && !timer.current) {
        timer.current = setTimeout(disarm, FOLLOW_AFTER_CLOSE_MS)
      }
    },
    [worktreeId, disarm]
  )
}

/** Orca's browser and markdown creators act on the active workspace, so those bring the project forward first. */
function inProject<A extends unknown[], R>(
  worktreeId: string,
  run: (...args: A) => R
): (...args: A) => R {
  return (...args) => {
    if (useAppStore.getState().activeWorktreeId !== worktreeId) {
      void activateWorktreeFromSidebar(worktreeId)
    }
    return run(...args)
  }
}

const noop = (): void => {}

const stopToHeader = (event: React.SyntheticEvent): void => event.stopPropagation()

// The menu reads only the strip's create actions; its tabs stay with the strip.
const NO_STRIP_TABS = {
  tabs: [],
  activeTabId: null,
  expandedPaneByTabId: {},
  onActivate: noop,
  onClose: noop,
  onCloseOthers: noop,
  onCloseToRight: noop,
  onCloseToLeft: noop,
  onSetCustomTitle: noop,
  onSetTabColor: noop,
  onTogglePaneExpand: noop
} satisfies Partial<TabBarProps>

function ProjectNewTabMenuContent({
  worktreeId,
  groupId,
  createMenu,
  onCreateWorktree
}: {
  worktreeId: string
  groupId: string
  createMenu: ReturnType<typeof useTabBarCreateMenuShell>
  onCreateWorktree: () => void
}): React.JSX.Element {
  const mobileEmulatorEnabled = useAppStore((s) => s.settings?.mobileEmulatorEnabled !== false)
  const commands = useTabGroupCreationCommands({
    groupId,
    worktreeId,
    worktreeState: { mobileEmulatorEnabled }
  })
  const runtime = useTabBarRuntimeModel({ worktreeId, groupId })
  const props: TabBarProps = {
    ...NO_STRIP_TABS,
    worktreeId,
    onNewTerminalTab: commands.newTerminalTab,
    onNewTerminalWithShell: commands.newTerminalWithShell,
    onNewBrowserTab: inProject(worktreeId, commands.newBrowserTab),
    onNewSimulatorTab: commands.newSimulatorTab,
    onOpenEntry: commands.openEntry,
    onNewFileTab: inProject(worktreeId, commands.newFileTab)
  }
  return (
    <TabBarNewTabMenuContent
      props={props}
      runtime={runtime}
      createMenu={createMenu}
      activeUnifiedTabId={null}
      activeClientHostedBrowserRowId={null}
      bot={null}
      sharedBot={null}
      botGroup={null}
      footer={
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={onCreateWorktree}>
            <GitBranchPlus className="size-4" />
            Yeni worktree…
          </DropdownMenuItem>
        </>
      }
    />
  )
}
