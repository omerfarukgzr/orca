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
import { RepoHeaderCreateWorkspaceButton } from '@/components/sidebar/worktree-list/rows/repo-header-project-actions'
import { isProjectViewEnabled } from './project-view-model'
import { selectMainWorktree } from './ProjectHeaderShell'

/** Project header "+" (SectionHeader hook, in place of Orca's): the tab strip's new-tab menu for the project's main, Orca's worktree create last. */
export function ProjectNewTabButton(
  props: React.ComponentProps<typeof RepoHeaderCreateWorkspaceButton>
): React.JSX.Element {
  const { repo, label, pinHost = false, hostLocalized = false, onCreateForRepo } = props
  const enabled = useAppStore((s) => isProjectViewEnabled(s.settings))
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
  const isActive = useAppStore((s) => s.activeWorktreeId === worktreeId)
  const tooltip = `${label}'de yeni sekme`
  return (
    <DropdownMenu
      modal={false}
      open={createMenu.newTabMenuOpen}
      onOpenChange={(open) => {
        // The tab strip's commands act on the active workspace, so the project's main opens first.
        if (open) {
          void activateWorktreeFromSidebar(worktreeId)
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
              onPointerDown={handleRepoHeaderActionPointerDown}
            >
              <Plus className="size-3" />
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent side="bottom" sideOffset={6}>
          {tooltip}
        </TooltipContent>
      </Tooltip>
      {createMenu.newTabMenuOpen && isActive && groupId ? (
        <ProjectNewTabMenuContent
          worktreeId={worktreeId}
          groupId={groupId}
          createMenu={createMenu}
          onCreateWorktree={onCreateWorktree}
        />
      ) : null}
    </DropdownMenu>
  )
}

const noop = (): void => {}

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
    onNewBrowserTab: commands.newBrowserTab,
    onNewSimulatorTab: commands.newSimulatorTab,
    onOpenEntry: commands.openEntry,
    onNewFileTab: commands.newFileTab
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
