import { useSyncExternalStore } from 'react'
import { useAppStore } from '@/store/index'
import {
  getAgentPages,
  isAgentPagesEnabled,
  subscribeAgentPages,
  type AgentPage
} from './agent-pages-store'

/** Who opened this page, or null when it is the user's own. */
export function useAgentPage(tabId: string): AgentPage | null {
  const enabled = useAppStore((s) => isAgentPagesEnabled(s.settings))
  const page = useSyncExternalStore(subscribeAgentPages, () => getAgentPages()[tabId])
  return enabled && page ? page : null
}
