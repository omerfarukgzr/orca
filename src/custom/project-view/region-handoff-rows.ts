import { useMemo } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { useAppStore } from '@/store/index'
import type { AppState } from '@/store/types'
import { pinnedFirst } from '@/lib/workspace/tabs/order/pinned-home-order'
import { useFocusedAgentPaneKey } from '@/components/sidebar/workspace-card/activity/focused-agent-row-highlight'
import { useWorktreeAgentActivation } from '@/lib/agent-session/open/use-worktree-agent-activation'
import { parsePaneKey } from '../../shared/workspace-layout/stable-pane-id'
import { chatPaneKey } from '../../shared/agent-session/view/chat-pane-address'
import { useWorktreeAgentKeys } from './worktree-agent-keys'
import type { Tab } from '../../shared/workspace-layout/tab-groups/tab-types'
import { useHandoffRows } from './HandoffBranch'
import { isBrowser, isTerminalLike, orderedTabs, type HandoffRow } from './project-view-model'
import { isCustomFeatureEnabled } from '../features'
import { tabWaitsForAnswer } from '../handoff-links/handoff-attention'
import { foldHandoffRows, useHandoffFoldStore } from './handoff-fold'
import { useBundleStore } from '../tab-bundle/bundle-store'
import { useBundleOf } from '../tab-bundle/use-bundles'
import { regionSections } from './region-bundles'
import type { RegionLayout } from './region-drop'

/** The region's tabs in the strip's order, worktree by worktree. */
function useRegionTabs(ids: readonly string[], keep: (tab: Tab) => boolean): Tab[] {
  const tabsByWorktree = useAppStore(
    useShallow((s) => ids.map((id) => s.unifiedTabsByWorktree[id]))
  )
  const groupsByWorktree = useAppStore(useShallow((s) => ids.map((id) => s.groupsByWorktree[id])))
  return useMemo(
    () =>
      ids.flatMap((_, i) =>
        pinnedFirst(
          orderedTabs(tabsByWorktree[i], groupsByWorktree[i], keep),
          (tab) => tab.isPinned === true
        )
      ),
    [ids, tabsByWorktree, groupsByWorktree, keep]
  )
}

const NO_OPENERS: ReadonlyMap<Tab, Tab> = new Map()

export function useRegionPages(ids: readonly string[]): RegionLayout {
  const bundleOf = useBundleOf()
  const closed = useBundleStore((s) => s.sidebarClosed)
  const pages = useRegionTabs(ids, isBrowser)
  const frontId = useAppStore((s) =>
    s.activeTabType === 'browser' && s.activeWorktreeId && ids.includes(s.activeWorktreeId)
      ? s.activeBrowserTabIdByWorktree[s.activeWorktreeId]
      : null
  )
  return useMemo(() => {
    const rows = pages.map((tab) => ({ tab, depth: 0, last: false, handoffs: 0, folded: false }))
    return {
      sections: regionSections(rows, bundleOf, closed, (tab) => tab.entityId === frontId),
      openerOf: NO_OPENERS
    }
  }, [pages, bundleOf, closed, frontId])
}

/** The region's terminal tabs as one handoff tree, so a handoff opened in another worktree of the project
 * still sits under the tab that opened it. */
export function useRegionTerminals(ids: readonly string[]): RegionLayout {
  const bundleOf = useBundleOf()
  const closed = useBundleStore((s) => s.sidebarClosed)
  const all = useHandoffRows(useRegionTabs(ids, isTerminalLike))
  const enabled = useAppStore((s) => isCustomFeatureEnabled('handoff-fold', s.settings))
  const folded = useHandoffFoldStore((s) => s.folded)
  // A session he is in, or one that asked him something, stays out of the fold and of a closed group.
  const kept = useAppStore(
    useShallow((s) =>
      all
        .filter(({ tab }) => isTerminalInFront(s, tab) || tabWaitsForAnswer(s, tab.entityId))
        .map(({ tab }) => tab.id)
    )
  )
  return useMemo(() => {
    const keep = (tab: Tab): boolean => kept.includes(tab.id)
    const rows = enabled
      ? foldHandoffRows(all, (tab) => folded.includes(tab.entityId), keep)
      : all.map((row) => ({ ...row, handoffs: 0, folded: false }))
    return { sections: regionSections(rows, bundleOf, closed, keep), openerOf: openersIn(all) }
  }, [all, enabled, folded, kept, bundleOf, closed])
}

function openersIn(rows: readonly HandoffRow[]): ReadonlyMap<Tab, Tab> {
  const openers = new Map<Tab, Tab>()
  const above: Tab[] = []
  for (const { tab, depth } of rows) {
    if (depth > 0) {
      openers.set(tab, above[depth - 1])
    }
    above[depth] = tab
  }
  return openers
}

/** The terminal the active worktree shows, or keeps behind a page. */
const isTerminalInFront = (state: AppState, tab: Tab): boolean =>
  state.activeWorktreeId === tab.worktreeId &&
  (tab.contentType === 'terminal'
    ? state.activeTabId === tab.entityId
    : state.groupsByWorktree[tab.worktreeId]?.some((group) => group.activeTabId === tab.id) ===
      true)

/** The agent rows a terminal tab carries in its own worktree (a split tab can carry several). */
export function useTabAgentRows(tab: Tab, worktreeId: string) {
  const roots = useWorktreeAgentKeys(worktreeId)
  const focusedPaneKey = useFocusedAgentPaneKey(worktreeId)
  const onActivate = useWorktreeAgentActivation(worktreeId)
  const keys = roots.filter(
    (key) =>
      parsePaneKey(key)?.tabId === tab.entityId ||
      (tab.contentType === 'agent-session' && key === chatPaneKey(tab.entityId))
  )
  return { keys, focusedPaneKey, onActivate }
}
