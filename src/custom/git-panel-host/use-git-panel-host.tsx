// Plugin panel hook: the Git panel of a project on a paired Mac talks to that Mac's Git, not this one's.
import React, { useEffect, useMemo, type RefObject } from 'react'
import {
  pluginFrameWindowOf,
  type PluginFrameElement
} from '@/components/plugins/frames/plugin-frame-element'
import type { PluginFrameHostOptions } from '@/components/plugins/frames/plugin-frame-host'
import { useOfflineRuntimeHostLabel } from '@/runtime/hosts/connections/use-offline-runtime-host'
import { useWorktreeRuntimeTarget } from '@/runtime/rpc/targets/use-worktree-runtime-target'
import { useAppStore } from '@/store/index'
import { useActiveWorktreeId } from '@/store/workspaces/selection/use-selected-worktree'
import { FRAME_EVENTS } from '../../shared/plugins/frames/plugin-frame-bridge'
import { pluginEvent } from '../../shared/plugins/frames/plugin-protocol'
import type { PluginPanelPush } from '../../shared/plugins/workers/plugin-panel-bridge-protocol'
import { isCustomFeatureEnabled } from '../features'
import { createGitPanelCalls } from './git-panel-calls'
import { createRemotePluginSession } from './remote-plugin-session'

/** The panel asks for the workspace again on this event and never reads its payload. */
const WORKSPACE_CHANGED: PluginPanelPush = {
  kind: 'event',
  event: 'workspace.changed',
  payload: { context: null }
}

export function useGitPanelHost(
  panel: { pluginKey: string; id: string } | null,
  frameRef: RefObject<PluginFrameElement | null>
): {
  /** Part of the frame key: the page's client lives in one Mac's worker, so another Mac needs a new page. */
  hostKey: string
  callHostMethod: PluginFrameHostOptions['callHostMethod']
  offlineNotice: React.JSX.Element | null
} {
  const enabled = useAppStore((s) => isCustomFeatureEnabled('git-panel-host', s.settings))
  const worktreeId = useActiveWorktreeId()
  const target = useWorktreeRuntimeTarget(worktreeId)
  const pluginKey = panel?.pluginKey
  const panelId = panel?.id
  const environmentId =
    enabled && target?.kind === 'environment' && pluginKey?.endsWith('.git-panel')
      ? target.environmentId
      : null
  const callHostMethod = useMemo(
    () =>
      environmentId && pluginKey && panelId
        ? createGitPanelCalls(
            createRemotePluginSession({ kind: 'environment', environmentId }, pluginKey, panelId),
            environmentId
          )
        : undefined,
    [environmentId, panelId, pluginKey]
  )

  // Main sees no workspace for any project of another Mac, so it never tells the panel of a change.
  useEffect(() => {
    if (environmentId) {
      pluginFrameWindowOf(frameRef.current)?.postMessage(
        pluginEvent(FRAME_EVENTS.push, WORKSPACE_CHANGED),
        '*'
      )
    }
  }, [environmentId, frameRef, worktreeId])

  const offlineHost = useOfflineRuntimeHostLabel(environmentId)
  return {
    hostKey: environmentId ? `:${environmentId}` : '',
    callHostMethod,
    offlineNotice: offlineHost ? (
      <p
        className="shrink-0 border-b border-border px-3 py-2 text-xs text-muted-foreground"
        data-git-panel-offline
      >
        {offlineHost} kapalı ya da ulaşılamıyor. Bağlanınca panel kendiliğinden devam eder.
      </p>
    ) : null
  }
}
