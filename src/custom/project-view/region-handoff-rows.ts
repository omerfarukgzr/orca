import { useMemo } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { useAppStore } from '@/store/index'
import type { AppState } from '@/store/types'
import { useFocusedAgentPaneKey } from '@/components/sidebar/workspace-card/activity/focused-agent-row-highlight'
import { useWorktreeAgentActivation } from '@/components/sidebar/workspace-card/activity/use-worktree-agent-activation'
import { parsePaneKey } from '../../shared/workspace-layout/stable-pane-id'
import { chatPaneKey } from '../../shared/agent-session/view/chat-pane-address'
import { useWorktreeAgentKeys } from './worktree-agent-keys'
import type { Tab } from '../../shared/workspace-layout/tab-groups/tab-types'
import { useHandoffRows } from './HandoffBranch'
import { isTerminalLike, orderedTabs } from './project-view-model'
import { isCustomFeatureEnabled } from '../features'
import { tabWaitsForAnswer } from '../handoff-links/handoff-attention'
import { foldHandoffRows, useHandoffFoldStore, type FoldableHandoffRow } from './handoff-fold'

/** The region's terminal tabs in sidebar order (worktree by worktree) as one handoff tree, so a handoff
 * opened in another worktree of the project still sits under the tab that opened it. `owner` gives
 * each row's worktree. */
export function useRegionHandoffRows(ids: readonly string[]): {
  rows: FoldableHandoffRow[]
  owner: Map<Tab, string>
} {
  const tabsByWorktree = useAppStore(
    useShallow((s) => ids.map((id) => s.unifiedTabsByWorktree[id]))
  )
  const groupsByWorktree = useAppStore(useShallow((s) => ids.map((id) => s.groupsByWorktree[id])))
  const owner = useMemo(() => {
    const map = new Map<Tab, string>()
    ids.forEach((worktreeId, i) => {
      for (const tab of orderedTabs(tabsByWorktree[i], groupsByWorktree[i], isTerminalLike)) {
        map.set(tab, worktreeId)
      }
    })
    return map
  }, [ids, tabsByWorktree, groupsByWorktree])
  const tabs = useMemo(() => [...owner.keys()], [owner])
  const all = useHandoffRows(tabs)
  const enabled = useAppStore((s) => isCustomFeatureEnabled('handoff-fold', s.settings))
  const folded = useHandoffFoldStore((s) => s.folded)
  // A handoff he is in, or one that asked him something, stays out of the fold.
  const kept = useAppStore(
    useShallow((s) =>
      all
        .filter(
          ({ tab, depth }) =>
            depth > 0 &&
            (isTerminalInFront(s, owner.get(tab), tab) || tabWaitsForAnswer(s, tab.entityId))
        )
        .map(({ tab }) => tab.id)
    )
  )
  const rows = useMemo(
    () =>
      enabled
        ? foldHandoffRows(
            all,
            (tab) => folded.includes(tab.entityId),
            (tab) => kept.includes(tab.id)
          )
        : all.map((row) => ({ ...row, handoffs: 0, folded: false })),
    [all, enabled, folded, kept]
  )
  return { rows, owner }
}

/** The terminal the active worktree shows, or keeps behind a page. */
const isTerminalInFront = (state: AppState, worktreeId: string | undefined, tab: Tab): boolean =>
  worktreeId !== undefined &&
  state.activeWorktreeId === worktreeId &&
  (tab.contentType === 'terminal'
    ? state.activeTabId === tab.entityId
    : state.groupsByWorktree[worktreeId]?.some((group) => group.activeTabId === tab.id) === true)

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
