// The page a `tab create` gets when its project already has the address open.
import type { AppState } from '../../renderer/src/store/types'
import { resolveNewBrowserTabProfile } from '@/store/slices/browser/profiles/browser-new-tab-profile'
import { getResolvedExecutionHostIdForWorktree } from '@/lib/workspace/ownership/resolved-worktree-execution-host'
import { activateBrowserWorkspaceTab } from '@/lib/browser/workspace/browser-workspace-tab-activation'
import { LOCAL_EXECUTION_HOST_ID } from '../../shared/execution-host/execution-host'
import type { BrowserTabCreateRequest } from '../../shared/browser/workspaces/browser-tab-create-request'
import type { Tab } from '../../shared/workspace-layout/tab-groups/tab-types'
import { customLog } from '../event-log/custom-log'
import { projectTabs } from '../project-view/layer-swap'
import { openProjectTab } from '../project-view/project-view-actions'
import { isBrowser, lastSeen } from '../project-view/project-view-model'
import { recentVisits } from '../project-view/visit-navigation'
import { isAgentPagesEnabled, shareAgentPage } from './agent-pages-store'
import { isSameAddress } from './same-address'

type OpenPage = { worktreeId: string; tab: Tab; pageId: string; failed: boolean }

const DEFAULT_PROFILE = 'default'

function findOpenPage(
  state: AppState,
  request: BrowserTabCreateRequest,
  worktreeId: string
): OpenPage | null {
  const host = getResolvedExecutionHostIdForWorktree(state, worktreeId)
  const matches = projectTabs(state, worktreeId, host).flatMap((entry) => {
    const browserTab = isBrowser(entry.tab)
      ? state.browserTabsByWorktree[entry.worktreeId]?.find(({ id }) => id === entry.tab.entityId)
      : undefined
    const pages = (browserTab ? state.browserPagesByWorkspace[browserTab.id] : undefined) ?? []
    const same = pages.filter(
      (page) =>
        // A page another Orca streams here is that Orca's.
        !page.browserRuntimeEnvironmentId &&
        (isSameAddress(request.url, page.url) ||
          isSameAddress(request.landedUrls?.[page.id] ?? '', page.url))
    )
    const page = same.find(({ id }) => id === browserTab?.activePageId) ?? same[0]
    return browserTab && page ? [{ ...entry, page, profile: browserTab.sessionProfileId }] : []
  })
  if (matches.length === 0) {
    return null
  }
  const profile =
    request.sessionProfileId !== undefined
      ? request.sessionProfileId
      : resolveNewBrowserTabProfile(state, worktreeId, LOCAL_EXECUTION_HOST_ID).sessionProfileId
  const usable = matches.filter(
    (match) => (match.profile ?? DEFAULT_PROFILE) === (profile ?? DEFAULT_PROFILE)
  )
  const seen = lastSeen(usable, recentVisits().pages)
  const match = usable.find(({ tab }) => tab === seen?.tab)
  return match
    ? {
        worktreeId: match.worktreeId,
        tab: match.tab,
        pageId: match.page.id,
        failed: match.page.loadError !== null
      }
    : null
}

/** `--focus`: the page comes front when the user is in the caller's workspace, else it waits in its own. */
function bringForward(state: AppState, open: OpenPage, worktreeId: string): void {
  activateBrowserWorkspaceTab({
    worktreeId: open.worktreeId,
    workspaceId: open.tab.entityId,
    pageId: open.pageId,
    ...(open.tab.executionHostId ? { executionHostId: open.tab.executionHostId } : {})
  })
  if (state.activeWorktreeId === worktreeId) {
    void openProjectTab(open.worktreeId, open.tab.id, open.tab.executionHostId)
  }
}

/** The page that already shows the address, whoever opened it, left as it is; null opens a new one. Only
 *  a terminal's `tab create` asks: a link, an extension or a paired device opens what it opens. */
export function takeOpenPage(
  state: AppState,
  request: BrowserTabCreateRequest,
  worktreeId: string
): OpenPage | null {
  const { callerTabId } = request
  if (
    !callerTabId ||
    !isAgentPagesEnabled(state.settings) ||
    request.split ||
    request.browserPageId ||
    request.browserTabId
  ) {
    return null
  }
  const open = findOpenPage(state, request, worktreeId)
  if (!open) {
    return null
  }
  if (request.activate) {
    bringForward(state, open, worktreeId)
  }
  shareAgentPage(callerTabId, open.tab.entityId)
  customLog('agent-pages', 'open page reused', {
    callerTabId,
    tabId: open.tab.entityId,
    worktreeId: open.worktreeId,
    reloaded: open.failed
  })
  return open
}
