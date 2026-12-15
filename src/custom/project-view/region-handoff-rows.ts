import { useMemo } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { useAppStore } from '@/store/index'
import { useFocusedAgentPaneKey } from '@/components/sidebar/workspace-card/activity/focused-agent-row-highlight'
import { useWorktreeAgentActivation } from '@/components/sidebar/workspace-card/activity/use-worktree-agent-activation'
import { parsePaneKey } from '../../shared/workspace-layout/stable-pane-id'
import { chatPaneKey } from '../../shared/agent-session/view/chat-pane-address'
import { useWorktreeAgentKeys } from './worktree-agent-keys'
import type { Tab } from '../../shared/workspace-layout/tab-groups/tab-types'
import { useHandoffRows } from './HandoffBranch'
import { isTerminalLike, orderedTabs, type HandoffRow } from './project-view-model'

/** The region's terminal tabs in sidebar order (worktree by worktree) as one handoff tree, so a handoff
 * opened in another worktree of the project still sits under the tab that opened it. `owner` gives
 * each row's worktree. */
export function useRegionHandoffRows(ids: readonly string[]): {
  rows: HandoffRow[]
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
  return { rows: useHandoffRows(tabs), owner }
}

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
