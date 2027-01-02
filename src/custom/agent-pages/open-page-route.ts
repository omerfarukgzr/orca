// Main: an agent's `tab create` answered with a page that was already open. The page can live in another
// worktree of the project, while commands without --page look only in the caller's own.
import {
  waitForTabFirstLoad,
  waitForTabRegistration
} from '../../main/browser/guest-lifecycle/browser-tab-registration-wait'
import type { RuntimeBrowserCommandHost } from '../../main/runtime/browser/commands/browser-command-contracts'

/** What `tab close` answers when the page stays, so the agent does not try again. */
export const PAGE_KEPT_REASON =
  'Tab left open: the user has looked at this page, so only the user closes it. Do not retry.'

const routes = new Map<string, string>()
/** Pages another worktree holds, by the worktree whose agent took them up; Orca names both on later commands. */
const heldElsewhere = new Map<string, Set<string>>()

/** `as-is` leaves the page alone; `retry` loads the address again on a page that failed to load it. */
export type OpenPageAnswer = 'as-is' | 'retry'

export async function takeUpOpenPage(
  host: Pick<RuntimeBrowserCommandHost, 'getAgentBrowserBridge' | 'getRuntimeBrowserPageRegistry'>,
  page: { browserPageId: string; url: string; answer: OpenPageAnswer },
  worktreeId: string | undefined
): Promise<void> {
  const { browserPageId, url, answer } = page
  // A sleeping page mounts first; later commands report it when it never does.
  await waitForTabRegistration(browserPageId).catch(() => {})
  const bridge = host.getAgentBrowserBridge()
  const webContentsId = bridge?.getRegisteredPageWebContentsId(browserPageId)
  if (!bridge || webContentsId === undefined) {
    return
  }
  host.getRuntimeBrowserPageRegistry().yieldSelection(worktreeId)
  bridge.setActiveTab(webContentsId, worktreeId)
  if (
    worktreeId &&
    bridge.getRegisteredPageWebContentsId(browserPageId, worktreeId) === undefined
  ) {
    routes.set(worktreeId, browserPageId)
    heldElsewhere.set(worktreeId, (heldElsewhere.get(worktreeId) ?? new Set()).add(browserPageId))
  }
  await (answer === 'retry'
    ? bridge.goto(url, undefined, browserPageId, { reportEffects: false }).catch(() => {})
    : waitForTabFirstLoad(browserPageId))
}

/** Names the taken-up page on a command that names none, until another tab becomes the worktree's. */
export async function withOpenPageTarget<
  T extends { page?: string; worktree?: string; index?: number }
>(
  host: Pick<RuntimeBrowserCommandHost, 'getAgentBrowserBridge' | 'resolveWorkspaceSelector'>,
  params: T
): Promise<T> {
  if (heldElsewhere.size === 0 || !params.worktree || params.index !== undefined) {
    return params
  }
  const worktreeId = (await host.resolveWorkspaceSelector(params.worktree)).id
  if (params.page) {
    return heldElsewhere.get(worktreeId)?.has(params.page)
      ? { ...params, worktree: undefined }
      : params
  }
  const page = routes.get(worktreeId)
  if (!page) {
    return params
  }
  if (host.getAgentBrowserBridge()?.getRoutedPageId(worktreeId) !== page) {
    routes.delete(worktreeId)
    return params
  }
  return { ...params, page, worktree: undefined }
}
