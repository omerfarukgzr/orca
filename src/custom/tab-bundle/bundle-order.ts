// Keeps a bundle's tabs side by side in Orca's stored order, and moves a whole bundle.
import { useAppStore } from '@/store/index'
import type { Tab } from '../../shared/workspace-layout/tab-groups/tab-types'
import { bundleOf, setTabBundle, useBundleStore } from './bundle-store'

/** Same order, except that every bundle's items follow its first one. */
export function sideBySide<T>(
  items: readonly T[],
  bundleIdOf: (item: T) => string | undefined
): T[] {
  const byBundle = new Map<string, T[]>()
  for (const item of items) {
    const id = bundleIdOf(item)
    if (id) {
      byBundle.set(id, [...(byBundle.get(id) ?? []), item])
    }
  }
  return items.flatMap((item) => {
    const id = bundleIdOf(item)
    const members = id ? byBundle.get(id) : undefined
    return members ? (members[0] === item ? members : []) : [item]
  })
}

export function findTab(tabId: string): Tab | undefined {
  for (const tabs of Object.values(useAppStore.getState().unifiedTabsByWorktree)) {
    const tab = tabs?.find((candidate) => candidate.id === tabId)
    if (tab) {
      return tab
    }
  }
  return undefined
}

const bundleIdOfTab = (tab: Tab | undefined): string | undefined =>
  tab && !tab.isPinned ? bundleOf(useBundleStore.getState(), tab.entityId)?.id : undefined

function storedOrder(groupId: string): {
  order: string[]
  bundleIdOf: (id: string) => string | undefined
} {
  const state = useAppStore.getState()
  const group = Object.values(state.groupsByWorktree)
    .flat()
    .find((candidate) => candidate.id === groupId)
  const tabs = new Map(
    (group ? (state.unifiedTabsByWorktree[group.worktreeId] ?? []) : []).map((tab) => [tab.id, tab])
  )
  return { order: group?.tabOrder ?? [], bundleIdOf: (id) => bundleIdOfTab(tabs.get(id)) }
}

function writeOrder(groupId: string, from: readonly string[], to: string[]): void {
  if (to.some((id, index) => id !== from[index])) {
    useAppStore.getState().reorderUnifiedTabs(groupId, to)
  }
}

/** Puts a tab in or out of a bundle, then lines the stored order up so shortcuts follow the strip. */
export function moveToBundle(tabId: string, bundleId: string | null): void {
  const tab = findTab(tabId)
  if (!tab) {
    return
  }
  setTabBundle(tab.entityId, bundleId)
  const { order, bundleIdOf } = storedOrder(tab.groupId)
  writeOrder(tab.groupId, order, sideBySide(order, bundleIdOf))
}

/** Moves every tab of the bundle beside `anchorId`. */
export function moveBundle(
  bundleId: string,
  groupId: string,
  anchorId: string,
  side: 'left' | 'right'
): void {
  const { order, bundleIdOf } = storedOrder(groupId)
  const members = order.filter((id) => bundleIdOf(id) === bundleId)
  const rest = order.filter((id) => !members.includes(id))
  const at = rest.indexOf(anchorId)
  if (at !== -1) {
    writeOrder(groupId, order, rest.toSpliced(at + (side === 'right' ? 1 : 0), 0, ...members))
  }
}

// A tab that moves to another pane leaves its bundle, unless the bundle's other tabs are there too.
useAppStore.subscribe((state, previous) => {
  if (state.unifiedTabsByWorktree === previous.unifiedTabsByWorktree) {
    return
  }
  for (const [worktreeId, tabs] of Object.entries(state.unifiedTabsByWorktree)) {
    const before = previous.unifiedTabsByWorktree[worktreeId]
    if (!tabs || !before || tabs === before) {
      continue
    }
    const groupBefore = new Map(before.map((tab) => [tab.id, tab.groupId]))
    for (const tab of tabs) {
      const from = groupBefore.get(tab.id)
      const id = from && from !== tab.groupId ? bundleIdOfTab(tab) : undefined
      if (
        id &&
        !tabs.some(
          (other) => other !== tab && other.groupId === tab.groupId && bundleIdOfTab(other) === id
        )
      ) {
        setTabBundle(tab.entityId, null)
      }
    }
  }
})

/** The next tab opened in this pane joins the bundle; opening one takes a moment and may fail. */
export function joinNextTab(worktreeId: string, groupId: string, bundleId: string): void {
  const read = (): readonly Tab[] => useAppStore.getState().unifiedTabsByWorktree[worktreeId] ?? []
  const known = new Set(read().map((tab) => tab.id))
  const stop = useAppStore.subscribe(() => {
    const opened = read().find((tab) => tab.groupId === groupId && !known.has(tab.id))
    if (opened) {
      end()
      // Not inside the store's own notification.
      queueMicrotask(() => moveToBundle(opened.id, bundleId))
    }
  })
  const timer = setTimeout(stop, 15_000)
  const end = (): void => {
    clearTimeout(timer)
    stop()
  }
}
