// Viewing side: the menus paired Orcas published, in this window's ids. The last word stays through a disconnect.
import type { RuntimeMobileSessionTabsResult } from '../../shared/remote-runtime/session-graph/runtime-session-contracts'
import { toWebTerminalSurfaceTabId } from '../../shared/workspace-layout/terminal-surface-id'
import type { HostMenuFacts } from './types'

export type HostPageName = { title: string; faviconUrl: string | null | undefined }
type WorkspaceMenu = {
  rows: ReadonlyMap<string, HostMenuFacts>
  /** By page id: layout frames draw a host's pages with no name. */
  pages: ReadonlyMap<string, HostPageName>
}

const NO_FACTS: HostMenuFacts = {}
/** environment → workspace → its rows. */
const hosts = new Map<string, Map<string, WorkspaceMenu>>()
let rows: ReadonlyMap<string, HostMenuFacts> = new Map()
let handoffs: Readonly<Record<string, string>> = {}
const listeners = new Set<() => void>()

export function subscribePublishedMenus(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Every published row by this window's tab entity id; a new map whenever one changed. */
export const publishedRows = (): ReadonlyMap<string, HostMenuFacts> => rows

/** Handoff tab → the tab it was opened from. */
export const publishedHandoffs = (): Readonly<Record<string, string>> => handoffs

export const publishedPageNames = (
  environmentId: string,
  worktreeId: string
): ReadonlyMap<string, HostPageName> | undefined => hosts.get(environmentId)?.get(worktreeId)?.pages

export function recordPublishedMenu(
  environmentId: string,
  worktreeId: string,
  tabs: RuntimeMobileSessionTabsResult['tabs']
): void {
  const facts = new Map<string, HostMenuFacts>()
  const pages = new Map<string, HostPageName>()
  for (const tab of tabs) {
    if (tab.type === 'terminal') {
      const { openerTabId, ...menu } = tab.menu ?? NO_FACTS
      facts.set(
        toWebTerminalSurfaceTabId(tab.parentTabId),
        openerTabId ? { ...menu, openerTabId: toWebTerminalSurfaceTabId(openerTabId) } : menu
      )
    } else if (tab.type === 'agent-session') {
      facts.set(tab.sessionId, tab.menu ?? NO_FACTS)
    } else if (tab.type === 'browser' && tab.placement?.kind !== 'client') {
      // A client-placed page runs in a desktop's own webview, which knows it better than its host.
      facts.set(tab.browserWorkspaceId, tab.menu ?? NO_FACTS)
      if (tab.browserPageId) {
        pages.set(tab.browserPageId, { title: tab.title.trim(), faviconUrl: tab.faviconUrl })
      }
    }
  }
  const byWorktree = hosts.get(environmentId) ?? new Map<string, WorkspaceMenu>()
  hosts.set(environmentId, byWorktree)
  const previous = byWorktree.get(worktreeId)
  byWorktree.set(worktreeId, { rows: facts, pages })
  if (previous && JSON.stringify([...previous.rows]) === JSON.stringify([...facts])) {
    return
  }
  const all = [...hosts.values()].flatMap((menus) => [...menus.values()])
  rows = new Map(all.flatMap((menu) => [...menu.rows]))
  handoffs = Object.fromEntries(
    // A page's opener is no handoff; only terminal and chat tabs hang under each other.
    [...rows].flatMap(([id, row]) => (row.openerTabId && !row.agent ? [[id, row.openerTabId]] : []))
  )
  listeners.forEach((listener) => listener())
}
