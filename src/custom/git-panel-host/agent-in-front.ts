// The agent conversation in front of the person: the Git panel shows the worktree it works in, not only the project's
// own folder. The plugin finds that worktree on the Mac the agent runs on; Orca only says which conversation it is.
import { useEffect } from 'react'
import { useFocusedAgentPaneKey } from '@/components/sidebar/workspace-card/activity/focused-agent-row-highlight'
import type { PanelActionCall } from '@/components/plugins/frames/plugin-frame-host'
import { useAppStore } from '@/store/index'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import type { AgentProviderSessionMetadata } from '../../shared/agent-session/lifecycle/agent-session-resume'
import type { PluginHostCallOutcome } from '../../shared/plugins/frames/plugin-protocol'
import { isPluginJsonObject } from '../../shared/plugins/manifest/plugin-json-object'

export type AgentInFront = Pick<AgentProviderSessionMetadata, 'id' | 'transcriptPath' | 'cwd'>

/** Reading the conversation again after each step is enough at this pace. */
const RECHECK_MS = 2000

// A diff or page opened from the panel comes to the front itself; the panel then stays with the agent it followed.
const lastByWorktree = new Map<string, AgentInFront | null>()

function withAgent(input: unknown): unknown {
  const worktreeId = useAppStore.getState().activeWorktreeId
  const agent = worktreeId ? lastByWorktree.get(worktreeId) : undefined
  return agent === undefined ? input : { ...(isPluginJsonObject(input) ? input : {}), agent }
}

type CallHost = (call: PanelActionCall) => Promise<PluginHostCallOutcome>

/** Adds the followed conversation when the panel asks which folder to show; without one it follows nobody. */
export function followingAgent(callHost: CallHost): CallHost {
  return (call) =>
    call.action === 'plugin.request' &&
    isPluginJsonObject(call.params) &&
    (call.params.name === 'workspace' || call.params.name === 'workspace.choose')
      ? callHost({ ...call, params: { ...call.params, input: withAgent(call.params.input) } })
      : callHost(call)
}

/** Calls `recheck` when another conversation comes to the front and while the one in front works. */
export function useAgentInFront(
  enabled: boolean,
  worktreeId: string | null,
  recheck: () => void
): void {
  const paneKey = useFocusedAgentPaneKey(worktreeId ?? '')
  const session = useAppStoreKey('agentStatusByPaneKey', (rows) =>
    paneKey ? rows.get(paneKey)?.providerSession : undefined
  )
  const step = useAppStoreKey('agentStatusByPaneKey', (rows) =>
    paneKey ? rows.get(paneKey)?.updatedAt : undefined
  )
  const inTerminal = useAppStoreKey(
    'activeTabType',
    (type) => type === 'terminal' || type === 'agent-session'
  )
  const { id, transcriptPath, cwd } = session ?? {}

  useEffect(() => {
    if (!enabled || !worktreeId || !inTerminal) {
      return
    }
    // The bridge takes JSON only: a key that holds `undefined` gets the whole request refused.
    const agent = id && { id, ...(transcriptPath && { transcriptPath }), ...(cwd && { cwd }) }
    lastByWorktree.set(worktreeId, agent || null)
    recheck()
  }, [cwd, enabled, id, inTerminal, recheck, transcriptPath, worktreeId])

  useEffect(() => {
    if (!enabled || step === undefined) {
      return
    }
    const timer = setTimeout(recheck, RECHECK_MS)
    return () => clearTimeout(timer)
  }, [enabled, recheck, step])
}
