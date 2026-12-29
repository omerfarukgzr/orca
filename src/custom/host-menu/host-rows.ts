// Host side, main process: joins what the windows publish and puts it on the rows paired Orcas read.
// Electron-free, so runtime code and tests can load it.
import type { RuntimeMobileSessionTabsResult } from '../../shared/remote-runtime/session-graph/runtime-session-contracts'
import type { RuntimeMobileSessionSnapshotTab } from '../../shared/remote-runtime/session-graph/runtime-mobile-session-tab-contracts'
import type { HostMenu, HostMenuFacts } from './types'

const byWindow = new Map<number, HostMenu>()
let joined: HostMenu = {}

/** A row waits only while no window has shown it, so one look in any window settles it. */
function join(): HostMenu {
  const next: HostMenu = {}
  for (const menu of byWindow.values()) {
    for (const [id, facts] of Object.entries(menu)) {
      const known = next[id]
      if (!known) {
        next[id] = facts
        continue
      }
      const { waitingSince, unopened, ...rest } = { ...known, ...facts }
      next[id] = {
        ...rest,
        ...(waitingSince && known.waitingSince && facts.waitingSince ? { waitingSince } : {}),
        ...(unopened && known.unopened && facts.unopened ? { unopened } : {})
      }
    }
  }
  return next
}

const same = (a: HostMenuFacts = {}, b: HostMenuFacts = {}): boolean =>
  a.openerTabId === b.openerTabId &&
  a.agent === b.agent &&
  a.waitingSince === b.waitingSince &&
  a.unopened === b.unopened &&
  a.bundle?.id === b.bundle?.id &&
  a.bundle?.name === b.bundle?.name &&
  a.bundle?.color === b.bundle?.color

function update(): Set<string> {
  const previous = joined
  joined = join()
  return new Set(
    [...Object.keys(previous), ...Object.keys(joined)].filter(
      (id) => !same(previous[id], joined[id])
    )
  )
}

/** Takes one window's menu; returns the tabs whose rows changed. */
export function setWindowMenu(windowId: number, menu: HostMenu): Set<string> {
  byWindow.set(windowId, menu)
  return update()
}

/** The window that holds this tab; any window, when none is asked for. */
export function windowWithTab(tabId?: string): number | undefined {
  return [...byWindow].find(([, menu]) => tabId === undefined || menu[tabId])?.[0]
}

/** The last window's menu stays: paired Orcas still read this host while it has no window. */
export function dropWindowMenu(windowId: number): Set<string> {
  if (byWindow.size > 1) {
    byWindow.delete(windowId)
  }
  return update()
}

/** A row's tab, by the id the host's window files it under. */
export function menuRowId(row: RuntimeMobileSessionSnapshotTab): string | null {
  switch (row.type) {
    case 'terminal':
      return row.parentTabId
    case 'browser':
      return row.browserWorkspaceId
    case 'agent-session':
      return row.sessionId
    default:
      return null
  }
}

export function withHostMenu(
  frame: RuntimeMobileSessionTabsResult
): RuntimeMobileSessionTabsResult {
  const tabs = frame.tabs.map((row) => {
    const menu = joined[menuRowId(row) ?? '']
    return menu && Object.keys(menu).length > 0 ? { ...row, menu } : row
  })
  return tabs.some((row, i) => row !== frame.tabs[i]) ? { ...frame, tabs } : frame
}

type RowLists = {
  mobileSessionTabsByWorktree: Iterable<
    readonly [string, { tabs: readonly RuntimeMobileSessionSnapshotTab[] }]
  >
  republishMobileSessionTabsSnapshot(worktreeId: string): void
}

/** Paired clients drop a same-version frame, so a changed row needs a new one. */
export function republishRows(lists: RowLists, tabIds: ReadonlySet<string>): void {
  // Collected first: republishing writes to the same map.
  const holding = Array.from(lists.mobileSessionTabsByWorktree).filter(([, { tabs }]) =>
    tabs.some((tab) => tabIds.has(menuRowId(tab) ?? ''))
  )
  for (const [worktreeId] of holding) {
    lists.republishMobileSessionTabsSnapshot(worktreeId)
  }
}
