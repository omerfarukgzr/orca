// What the Git panel asks while its project is on a paired Mac: Git runs there, the window's own things stay here.
import { useAppStore } from '@/store/index'
import { selectKnownWorktreeById } from '@/store/workspaces/selection/known-worktree-selection'
import { joinPath } from '@/lib/path'
import {
  callPanelActionViaPreload,
  type PanelActionCall
} from '@/components/plugins/frames/plugin-frame-host'
import { detectLanguage } from '../../shared/editor-language/editor-language-detect'
import { relativePathInsideRoot } from '../../shared/file-access/cross-platform-path'
import { isPluginJsonObject } from '../../shared/plugins/manifest/plugin-json-object'
import { shortPluginBranchName } from '../../shared/plugins/events/plugin-events'
import type { PluginHostCallOutcome } from '../../shared/plugins/frames/plugin-protocol'
import { pluginWorkspaceId } from '../../shared/plugins/workers/plugin-host-api-workspace-methods'
import type { Worktree } from '../../shared/worktree/types'
import type { PluginRequestParams, RemotePluginSession } from './remote-plugin-session'

const answer = (output: unknown): PluginHostCallOutcome => ({ ok: true, value: { output } })

/** Updating this Mac's plugin and copying a picture belong to the Mac the person sits at. */
const STAYS_HERE = /^(update|report\.picture)\./

type ActiveWorktree = Pick<Worktree, 'id' | 'identity' | 'path' | 'branch' | 'displayName'>

function activeWorktree(): ActiveWorktree | null {
  const state = useAppStore.getState()
  return selectKnownWorktreeById(state, state.activeWorktreeId)
}

/** No workspace id: the raw form carries a path, which Orca never hands to a frame. */
const frameContext = (worktree: ActiveWorktree) => ({
  displayName: worktree.displayName,
  branch: shortPluginBranchName(worktree.branch),
  terminals: []
})

/** The worker looks the id up in its own list; without one it would fall back to that Mac's focus. */
function withWorkspace(input: unknown, worktree: ActiveWorktree | null): unknown {
  const context = worktree && {
    ...frameContext(worktree),
    workspaceId: pluginWorkspaceId({ id: worktree.id, identityKey: worktree.identity?.key })
  }
  return { ...(isPluginJsonObject(input) ? input : {}), context }
}

/** The worker falls back to a workspace of the same name; Git must never run in another folder. */
function sameFolderOnly(
  outcome: PluginHostCallOutcome,
  worktree: ActiveWorktree | null
): PluginHostCallOutcome {
  const output = outcome.ok && isPluginJsonObject(outcome.value) ? outcome.value.output : null
  if (
    !isPluginJsonObject(output) ||
    output.status !== 'local' ||
    (worktree &&
      typeof output.path === 'string' &&
      relativePathInsideRoot(worktree.path, output.path) === '')
  ) {
    return outcome
  }
  return answer(worktree ? { status: 'unmatched', name: worktree.displayName } : { status: 'none' })
}

async function readWorkspace(
  session: RemotePluginSession,
  params: PluginRequestParams
): Promise<PluginHostCallOutcome> {
  // Answers can arrive out of order when projects change quickly: only the current one's may stand.
  for (;;) {
    const worktree = activeWorktree()
    const outcome = await session.request({
      ...params,
      input: withWorkspace(params.input, worktree)
    })
    if (activeWorktree()?.id === worktree?.id) {
      return sameFolderOnly(outcome, worktree)
    }
  }
}

/** Opens the paired Mac's file in this window; false leaves the panel to show it itself. */
function openFileHere(input: unknown, environmentId: string): boolean {
  const worktree = activeWorktree()
  if (
    !worktree ||
    !isPluginJsonObject(input) ||
    typeof input.root !== 'string' ||
    typeof input.path !== 'string' ||
    input.path.split('/').includes('..')
  ) {
    return false
  }
  const filePath = joinPath(input.root, input.path)
  const relativePath = relativePathInsideRoot(worktree.path, filePath)
  if (!relativePath) {
    return false
  }
  useAppStore.getState().openFile({
    filePath,
    relativePath,
    worktreeId: worktree.id,
    runtimeEnvironmentId: environmentId,
    language: detectLanguage(filePath),
    mode: 'edit'
  })
  return true
}

function readRequest(params: unknown): PluginRequestParams | null {
  return isPluginJsonObject(params) && typeof params.name === 'string'
    ? {
        name: params.name,
        input: params.input,
        ...(typeof params.timeoutMs === 'number' ? { timeoutMs: params.timeoutMs } : {})
      }
    : null
}

export function createGitPanelCalls(
  session: RemotePluginSession,
  environmentId: string
): (call: PanelActionCall) => Promise<PluginHostCallOutcome> {
  return async (call) => {
    if (call.action === 'workspace.readContext') {
      const worktree = activeWorktree()
      return { ok: true, value: worktree && frameContext(worktree) }
    }
    const request = call.action === 'plugin.request' ? readRequest(call.params) : null
    if (!request || STAYS_HERE.test(request.name)) {
      return callPanelActionViaPreload(call)
    }
    switch (request.name) {
      case 'workspace':
      case 'workspace.choose':
        return readWorkspace(session, request)
      case 'diagnostics':
        return session.request({
          ...request,
          input: withWorkspace(request.input, activeWorktree())
        })
      case 'openFile':
        return answer({ opened: openFileHere(request.input, environmentId) })
      // The other Mac would open its own tab; not taken, the panel shows the diff itself.
      case 'tab.open':
        return answer({ taken: false })
      case 'centre.state':
        return answer({ shown: false })
      default:
        return session.request(request)
    }
  }
}
