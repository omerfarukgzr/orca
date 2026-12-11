import { ORCA_BROWSER_PARTITION } from '../../shared/browser/browser-session-partition'
import { isProjectViewEnabled } from './project-view-model'

type Session = { sessionProfileId?: string | null; sessionPartition?: string | null }

/** Only the fields a join reads, so the store slice and the agent bridge can both pass their own state. */
type JoinState = {
  settings: object | null
  browserTabsByWorktree: Record<
    string,
    readonly ({ id: string; activePageId?: string | null } & Session)[]
  >
  unifiedTabsByWorktree: Record<
    string,
    readonly { id: string; entityId: string; groupId: string; contentType: string }[]
  >
  createBrowserPage: (
    workspaceId: string,
    url: string,
    options?: { activate?: boolean; title?: string; browserRuntimeEnvironmentId?: string | null }
  ) => { id: string } | null
  focusGroup: (worktreeId: string, groupId: string) => void
  activateTab: (tabId: string) => void
  setActiveBrowserTab: (tabId: string, worktreeId?: string) => void
  setActiveTabType: (type: 'browser', worktreeId: string) => void
}

/** Tab-creation options that ask for something a page in the project's browser cannot be.
 *  A split is only where a new tab would go, so a link still joins. */
type CreateOptions = {
  docLocation?: unknown
  namedByPage?: unknown
  browserPageId?: string
  browserRuntimeEnvironmentId?: string | null
  sessionProfileId?: string | null
  sessionPartition?: string | null
}

/** The project's browser a new tab should join instead, or null for Orca's own behavior. */
export function projectBrowserToJoin(
  state: Pick<JoinState, 'settings' | 'browserTabsByWorktree'>,
  worktreeId: string,
  options: CreateOptions | undefined
): string | null {
  if (!isProjectViewEnabled(state.settings)) {
    return null
  }
  if (
    options?.docLocation ||
    options?.namedByPage ||
    options?.browserPageId ||
    options?.browserRuntimeEnvironmentId
  ) {
    return null
  }
  const browser = state.browserTabsByWorktree[worktreeId]?.[0]
  return browser && sameSession(browser, options) ? browser.id : null
}

/** Links name the default partition outright; the project's browser leaves it unset. */
function sameSession(browser: Session, options: Session | undefined): boolean {
  const partition = (s: Session | undefined): string =>
    s?.sessionPartition ?? ORCA_BROWSER_PARTITION
  return (
    (browser.sessionProfileId ?? null) === (options?.sessionProfileId ?? null) &&
    partition(browser) === partition(options)
  )
}

function bringBrowserFront(state: JoinState, worktreeId: string, workspaceId: string): void {
  const tab = state.unifiedTabsByWorktree[worktreeId]?.find(
    (t) => t.contentType === 'browser' && t.entityId === workspaceId
  )
  if (!tab) {
    return
  }
  state.focusGroup(worktreeId, tab.groupId)
  state.activateTab(tab.id)
  state.setActiveBrowserTab(workspaceId, worktreeId)
  state.setActiveTabType('browser', worktreeId)
}

/** createBrowserTab hook: a link opens as a page in the project's browser, not as a new tab. */
export function joinProjectBrowserTab<W extends { id: string }>(
  get: () => JoinState & { browserTabsByWorktree: Record<string, readonly W[]> },
  worktreeId: string,
  url: string,
  options: (CreateOptions & { activate?: boolean; title?: string }) | undefined
): W | null {
  const workspaceId = projectBrowserToJoin(get(), worktreeId, options)
  if (!workspaceId) {
    return null
  }
  const activate = options?.activate !== false
  // The link is the browser's current page even when it opens behind: Orca later shows the returned tab.
  const page = get().createBrowserPage(workspaceId, url, { activate: true, title: options?.title })
  if (!page) {
    return null
  }
  if (activate) {
    bringBrowserFront(get(), worktreeId, workspaceId)
  }
  const joined = get().browserTabsByWorktree[worktreeId]?.find((w) => w.id === workspaceId)
  return (joined as W | undefined) ?? null
}

type AgentTabRequest = {
  requestId: string
  url: string
  activate?: boolean
  split?: unknown
  browserPageId?: string
  sessionProfileId?: string | null
  sessionPartition?: string | null
}

/** Agent tab-create hook: the page joins the project's browser and the agent gets that page's id. */
export function joinProjectBrowserForAgent(
  state: JoinState,
  worktreeId: string,
  data: AgentTabRequest,
  deps: {
    layoutOwnerIsMain: boolean
    acquireLease: (worktreeId: string, browserPageId: string) => void
    reply: (args: { requestId: string; browserPageId: string }) => void
  }
): boolean {
  // A layout-owner build answers through main's frame; leave that path to Orca.
  if (deps.layoutOwnerIsMain) {
    return false
  }
  const workspaceId = projectBrowserToJoin(state, worktreeId, data)
  if (!workspaceId) {
    return false
  }
  const activate = data.activate === true
  const page = state.createBrowserPage(workspaceId, data.url, {
    title: data.url,
    browserRuntimeEnvironmentId: null,
    activate
  })
  if (!page) {
    return false
  }
  if (activate) {
    bringBrowserFront(state, worktreeId, workspaceId)
  }
  deps.acquireLease(worktreeId, page.id)
  deps.reply({ requestId: data.requestId, browserPageId: page.id })
  return true
}

/** Wraps Orca's createBrowserTab: a joined page wins, otherwise Orca's own function runs untouched. */
export function withProjectBrowserJoin<
  O extends (CreateOptions & { activate?: boolean; title?: string }) | undefined,
  W extends { id: string }
>(
  get: () => JoinState & { browserTabsByWorktree: Record<string, readonly W[]> },
  create: (worktreeId: string, url: string, options?: O) => W
): (worktreeId: string, url: string, options?: O) => W {
  return (worktreeId, url, options) =>
    joinProjectBrowserTab(get, worktreeId, url, options) ?? create(worktreeId, url, options)
}
