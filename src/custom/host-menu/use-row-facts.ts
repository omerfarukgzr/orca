import { useSyncExternalStore } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { useAppStore } from '@/store/index'
import type { Tab } from '../../shared/workspace-layout/tab-groups/tab-types'
import { getAgentPages, subscribeAgentPages } from '../agent-pages/agent-pages-store'
import { publishedRows, subscribePublishedMenus } from './published-menus'
import { rowFacts, type RowFacts } from './row-facts'

/** Re-renders the caller when a menu source outside the store changed. */
export function useMenuSources(): void {
  useSyncExternalStore(subscribePublishedMenus, publishedRows)
  useSyncExternalStore(subscribeAgentPages, getAgentPages)
}

export function useRowFacts(worktreeId: string, tab: Tab): RowFacts {
  useMenuSources()
  return useAppStore(useShallow((s) => rowFacts(s, worktreeId, tab)))
}
