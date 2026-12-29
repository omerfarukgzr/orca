// Requests to a plugin's worker on a paired Mac, over the panel RPCs Orca already serves to paired clients.
import type { PluginFrameEntry } from '../../shared/plugins/frames/plugin-frame-bridge'
import type { PluginHostCallOutcome } from '../../shared/plugins/frames/plugin-protocol'
import type { RuntimeClientTarget } from '../../shared/remote-runtime/host-catalog/runtime-client-target'
import { errorMessage } from '../../shared/errors/error-message'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'

const DEFAULT_REQUEST_MS = 60_000
/** Room for the network on top of the worker's own deadline, so its answer or timeout still arrives. */
const NETWORK_MARGIN_MS = 10_000

export type PluginRequestParams = { name: string; input?: unknown; timeoutMs?: number }

export type RemotePluginSession = {
  request: (params: PluginRequestParams) => Promise<PluginHostCallOutcome>
}

export function createRemotePluginSession(
  target: RuntimeClientTarget,
  pluginKey: string,
  panelId: string
): RemotePluginSession {
  // The other Mac ties a session to the connection, so a reconnect needs a new one.
  let session: Promise<string | null> | null = null
  const open = (): Promise<string | null> => {
    session ??= callRuntimeRpc<PluginFrameEntry | null>(target, 'plugins.readPanelEntry', {
      pluginKey,
      panelId
    }).then((entry) => entry?.sessionToken ?? null)
    return session
  }

  const attempt = async (params: PluginRequestParams): Promise<PluginHostCallOutcome> => {
    const opened = open()
    const forget = (): void => {
      if (session === opened) {
        session = null
      }
    }
    try {
      const sessionToken = await opened
      if (!sessionToken) {
        forget()
        return { ok: false, code: 'unavailable', error: 'the plugin is not enabled on that Mac' }
      }
      const { outcome } = await callRuntimeRpc<{ outcome: PluginHostCallOutcome }>(
        target,
        'plugins.panelAction',
        { sessionToken, action: 'plugin.request', params },
        { responseTimeoutMs: (params.timeoutMs ?? DEFAULT_REQUEST_MS) + NETWORK_MARGIN_MS }
      )
      if (!outcome.ok && (outcome.code === 'invalid_request' || outcome.code === 'unavailable')) {
        forget()
      }
      return outcome
    } catch (error) {
      forget()
      return { ok: false, code: 'unavailable', error: errorMessage(error) }
    }
  }

  return {
    request: async (params) => {
      const outcome = await attempt(params)
      // Only a refused session is sent again: it never reached the worker. A lost answer is not, or a
      // commit could run twice.
      return !outcome.ok && outcome.code === 'invalid_request' ? attempt(params) : outcome
    }
  }
}
