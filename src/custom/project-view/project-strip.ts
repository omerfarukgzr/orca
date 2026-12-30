import { useMemo } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { useAppStore } from '@/store/index'
import type { AppState } from '@/store/types'
import type { TabBarItem } from '@/components/tab-bar/model/tab-bar-item-model'
import type { TabBarItemActions } from '@/components/tab-bar/model/use-tab-bar-item-actions'
import { resolveClientHostedBrowserRowStripGroupId } from '@/components/tab-bar/browser-tabs/client-hosted-browser-row-strip-placement'
import type { Tab } from '../../shared/workspace-layout/tab-groups/tab-types'
import type { BrowserWorkspace } from '../../shared/browser/workspaces/browser-workspace-types'
import type { TerminalTab } from '../../shared/workspace-layout/terminal-tab-types'
import { getRepoIdFromWorktreeId } from '../../shared/worktree/id'
import { isProjectViewEnabled, isTerminalLike, orderedTabs } from './project-view-model'
import { projectWorktreeIds } from './project-groups'
import { closeProjectTab, openProjectTab } from './project-view-actions'

const NO_PEERS: readonly string[] = []
/** A tab another worktree of the project lends this strip, with where it lives. */
const lentTabOwner = new WeakMap<TabBarItem, { worktreeId: string; groupId: string }>()

/** The project's worktrees in sidebar order, when this strip is its worktree's first one. */
function stripPeers(state: AppState, worktreeId: string, groupId: string): readonly string[] {
  if (!isProjectViewEnabled(state.settings)) {
    return NO_PEERS
  }
  if (
    resolveClientHostedBrowserRowStripGroupId(state.groupsByWorktree[worktreeId] ?? []) !== groupId
  ) {
    return NO_PEERS
  }
  const project = projectWorktreeIds(state, getRepoIdFromWorktreeId(worktreeId))
  return project.length > 1 && project.includes(worktreeId) ? project : NO_PEERS
}

type LentSource = Pick<
  AppState,
  'unifiedTabsByWorktree' | 'groupsByWorktree' | 'tabsByWorktree' | 'browserTabsByWorktree'
>

function lentItems(state: LentSource, worktreeId: string): TabBarItem[] {
  const tabs = orderedTabs(
    state.unifiedTabsByWorktree[worktreeId],
    state.groupsByWorktree[worktreeId],
    (tab) => isTerminalLike(tab) || tab.contentType === 'browser'
  )
  const terminals = new Map((state.tabsByWorktree[worktreeId] ?? []).map((t) => [t.id, t]))
  const pages = new Map((state.browserTabsByWorktree[worktreeId] ?? []).map((b) => [b.id, b]))
  return tabs.flatMap((tab) =>
    toItem(tab, worktreeId, terminals, pages).map((item) => {
      lentTabOwner.set(item, { worktreeId, groupId: tab.groupId })
      return item
    })
  )
}

function toItem(
  tab: Tab,
  worktreeId: string,
  terminals: Map<string, TerminalTab>,
  pages: Map<string, BrowserWorkspace>
): TabBarItem[] {
  const isPinned = tab.isPinned === true
  if (tab.contentType === 'agent-session') {
    return [
      {
        type: 'agent-session',
        id: tab.id,
        unifiedTabId: tab.id,
        isPinned,
        data: { ...tab, contentType: 'agent-session' }
      }
    ]
  }
  if (tab.contentType === 'browser') {
    const page = pages.get(tab.entityId)
    return page
      ? [
          {
            type: 'browser',
            id: tab.entityId,
            unifiedTabId: tab.id,
            isPinned,
            data: { ...page, tabId: tab.id }
          }
        ]
      : []
  }
  const terminal = terminals.get(tab.entityId)
  // Same fields Orca's own strip builds from the unified tab (useTabGroupItemProjections).
  const data: TerminalTab & { unifiedTabId: string } = {
    id: tab.entityId,
    unifiedTabId: tab.id,
    ptyId: terminal?.ptyId ?? null,
    worktreeId,
    title: tab.label || terminal?.title || '',
    defaultTitle: terminal?.defaultTitle,
    quickCommandLabel: terminal?.quickCommandLabel ?? tab.quickCommandLabel ?? null,
    generatedTitle: terminal?.generatedTitle ?? tab.generatedLabel ?? null,
    aiVaultTitle: tab.aiVaultTitle ?? terminal?.aiVaultTitle ?? null,
    customTitle: tab.customLabel ?? terminal?.customTitle ?? null,
    color: tab.color ?? terminal?.color ?? null,
    sortOrder: tab.sortOrder,
    createdAt: tab.createdAt,
    generation: terminal?.generation,
    shellOverride: terminal?.shellOverride,
    startupCwd: terminal?.startupCwd,
    launchAgent: terminal?.launchAgent,
    pendingActivationSpawn: terminal?.pendingActivationSpawn
  }
  return [{ type: 'terminal', id: tab.entityId, unifiedTabId: tab.id, isPinned, data }]
}

/** Tab strip hook: in the project view a worktree's strip carries the tabs of the project's
 *  other worktrees too, in sidebar order, on the same terminal/page layer. */
export function useProjectStripItems(
  ownItems: TabBarItem[],
  worktreeId: string,
  groupId: string,
  activeTabType: string | undefined
): TabBarItem[] {
  const peers = useAppStore(useShallow((s) => stripPeers(s, worktreeId, groupId)))
  // Each peer's own buckets: a write to another worktree leaves the strip alone.
  const unified = useAppStore(useShallow((s) => peers.map((id) => s.unifiedTabsByWorktree[id])))
  const groups = useAppStore(useShallow((s) => peers.map((id) => s.groupsByWorktree[id])))
  const terminals = useAppStore(useShallow((s) => peers.map((id) => s.tabsByWorktree[id])))
  const pages = useAppStore(useShallow((s) => peers.map((id) => s.browserTabsByWorktree[id])))
  return useMemo(() => {
    if (peers.length === 0) {
      return ownItems
    }
    const browserFront = activeTabType === 'browser'
    return peers.flatMap((id, i) => {
      if (id === worktreeId) {
        return ownItems
      }
      const source: LentSource = {
        unifiedTabsByWorktree: { [id]: unified[i] },
        groupsByWorktree: { [id]: groups[i] },
        tabsByWorktree: { [id]: terminals[i] },
        browserTabsByWorktree: { [id]: pages[i] }
      }
      return lentItems(source, id).filter((item) => (item.type === 'browser') === browserFront)
    })
  }, [peers, unified, groups, terminals, pages, ownItems, worktreeId, activeTabType])
}

/** Where a lent tab lives, so its row drags, reads and menus as its own worktree's. */
export function projectStripOwner(
  item: TabBarItem
): { worktreeId: string; groupId: string } | null {
  return lentTabOwner.get(item) ?? null
}

function lentTab(
  stripWorktreeId: string,
  visibleId: string
): { worktreeId: string; tabId: string } | null {
  const state = useAppStore.getState()
  if (!isProjectViewEnabled(state.settings)) {
    return null
  }
  const owns = (tabs: readonly Tab[] | undefined): Tab | undefined =>
    tabs?.find((t) => t.id === visibleId || t.entityId === visibleId)
  if (owns(state.unifiedTabsByWorktree[stripWorktreeId])) {
    return null
  }
  for (const [worktreeId, tabs] of Object.entries(state.unifiedTabsByWorktree)) {
    const tab = worktreeId === stripWorktreeId ? undefined : owns(tabs)
    if (tab) {
      return { worktreeId, tabId: tab.id }
    }
  }
  return null
}

/** TabBar hook: a lent tab opens and closes in its own worktree; group-relative closes skip it. */
export function useProjectStripActions(
  actions: TabBarItemActions,
  worktreeId: string
): TabBarItemActions {
  return useMemo(() => {
    const open =
      (own: (id: string) => void) =>
      (id: string): void => {
        const lent = lentTab(worktreeId, id)
        if (lent) {
          void openProjectTab(lent.worktreeId, lent.tabId)
        } else {
          own(id)
        }
      }
    const close =
      (own: (id: string) => void) =>
      (id: string): void => {
        const lent = lentTab(worktreeId, id)
        if (lent) {
          closeProjectTab(lent.worktreeId, lent.tabId)
        } else {
          own(id)
        }
      }
    const ownOnly =
      (own: (id: string) => void) =>
      (id: string): void => {
        if (!lentTab(worktreeId, id)) {
          own(id)
        }
      }
    return {
      ...actions,
      activateTerminal: open(actions.activateTerminal),
      activateFile: open(actions.activateFile),
      activateBrowserTab: open(actions.activateBrowserTab),
      activateAgentSession: open(actions.activateAgentSession),
      close: close(actions.close),
      closeFile: close(actions.closeFile),
      closeBrowserTab: close(actions.closeBrowserTab),
      closeOthers: ownOnly(actions.closeOthers),
      closeToRight: ownOnly(actions.closeToRight),
      closeToLeft: ownOnly(actions.closeToLeft),
      duplicateBrowserTab: (id, unifiedTabId) => {
        if (!lentTab(worktreeId, id)) {
          actions.duplicateBrowserTab(id, unifiedTabId)
        }
      }
    }
  }, [actions, worktreeId])
}
