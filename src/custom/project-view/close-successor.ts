import type { Tab, TabGroup } from '../../shared/workspace-layout/tab-groups/tab-types'
import type { TabVisit } from './visit-history'

const isPage = (tab: Pick<Tab, 'contentType'>): boolean => tab.contentType === 'browser'

/** What comes front when the front tab closes: the project's last visited tab of the same layer, and
 *  the other layer only once this one is empty. Scopes are tried in order; null when all are empty. */
export function closeSuccessor(args: {
  closed: Tab
  group: TabGroup | undefined
  scopes: readonly (readonly string[])[]
  tabsByWorktree: Readonly<Record<string, readonly Tab[] | undefined>>
  recent: { pages: readonly string[]; terminals: readonly string[] }
}): TabVisit | null {
  const { closed, group, scopes, tabsByWorktree, recent } = args
  for (const scope of scopes) {
    const open = scope.flatMap((worktreeId) =>
      (tabsByWorktree[worktreeId] ?? [])
        .filter((tab) => tab.id !== closed.id)
        .map((tab) => ({ worktreeId, tab }))
    )
    for (const pages of [isPage(closed), !isPage(closed)]) {
      const layer = new Map(
        open.filter(({ tab }) => isPage(tab) === pages).map((entry) => [entry.tab.id, entry])
      )
      if (layer.size === 0) {
        continue
      }
      const newest = [...layer.values()].reduce((best, entry) =>
        (entry.tab.lastFocusedAt ?? 0) > (best.tab.lastFocusedAt ?? 0) ? entry : best
      )
      const order = group?.tabOrder.filter((id) => id === closed.id || layer.has(id)) ?? []
      const at = order.indexOf(closed.id)
      const pick =
        (pages ? recent.pages : recent.terminals).findLast((id) => layer.has(id)) ??
        group?.recentTabIds?.findLast((id) => layer.has(id)) ??
        (newest.tab.lastFocusedAt ? newest.tab.id : undefined) ??
        (at === -1 ? undefined : (order[at + 1] ?? order[at - 1])) ??
        newest.tab.id
      const hit = layer.get(pick)
      if (hit) {
        return { worktreeId: hit.worktreeId, tabId: hit.tab.id }
      }
    }
  }
  return null
}

let picker: ((closingTabId: string) => string | null) | null = null

/** Set once the store exists; the tab slice asks through here, so it never imports the store. */
export function setCloseSuccessorPicker(next: (closingTabId: string) => string | null): void {
  picker = next
}

/** Tab slice hook: the project view's successor when it sits in this group, else Orca's own pick. */
export function pickCloseSuccessor(
  tabOrder: readonly string[],
  closingTabId: string
): string | null {
  const id = picker?.(closingTabId) ?? null
  return id !== null && tabOrder.includes(id) ? id : null
}
