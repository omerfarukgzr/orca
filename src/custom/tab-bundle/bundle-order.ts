// Keeps a bundle's tabs side by side in Orca's stored order, and makes the changes to them.
import { useAppStore } from '@/store/index'
import type { Tab, TabGroup } from '../../shared/workspace-layout/tab-groups/tab-types'
import type { BundleEdit } from './bundle-edit'
import {
  bundleOf,
  changeBundle,
  dissolveBundle,
  setTabBundle,
  useBundleStore
} from './bundle-store'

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

function groupOf(groupId: string): TabGroup | undefined {
  return Object.values(useAppStore.getState().groupsByWorktree)
    .flat()
    .find((candidate) => candidate.id === groupId)
}

function writeOrder(groupId: string, from: readonly string[], to: string[]): void {
  if (to.some((id, index) => id !== from[index])) {
    useAppStore.getState().reorderUnifiedTabs(groupId, to)
  }
}

/** Makes a change to this Mac's own bundles; false when its tab or bundle is not here. */
export function applyBundleEdit(edit: BundleEdit): boolean {
  if (edit.do !== 'join') {
    if (!useBundleStore.getState().bundles[edit.bundle]) {
      return false
    }
    if (edit.do === 'dissolve') {
      dissolveBundle(edit.bundle)
    } else {
      const { name, color } = edit
      changeBundle(edit.bundle, { ...(name ? { name } : {}), ...(color ? { color } : {}) })
    }
    return true
  }
  const tab = Object.values(useAppStore.getState().unifiedTabsByWorktree)
    .flatMap((tabs) => tabs ?? [])
    .find((candidate) => candidate.entityId === edit.tab)
  if (!tab || tab.isPinned) {
    return false
  }
  setTabBundle(tab.entityId, edit.bundle)
  // The stored order lines up too, so shortcuts follow the strip.
  const order = groupOf(tab.groupId)?.tabOrder ?? []
  writeOrder(
    tab.groupId,
    order,
    sideBySide(order, (id) => bundleIdOfTab(findTab(id)))
  )
  return true
}

/** Moves these tabs, a whole bundle, beside `anchorId`. A paired Mac's order goes to it by Orca's own way. */
export function moveTabsBeside(
  members: readonly string[],
  groupId: string,
  anchorId: string,
  side: 'left' | 'right'
): void {
  const order = groupOf(groupId)?.tabOrder ?? []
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
