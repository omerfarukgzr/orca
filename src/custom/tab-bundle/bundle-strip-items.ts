// Tab strip hook: a bundle's tabs stand together; a closed bundle keeps one slot for its label.
import { useMemo, useSyncExternalStore } from 'react'
import { useAppStore } from '@/store/index'
import { useWorktreeRuntimeTarget } from '@/runtime/rpc/targets/use-worktree-runtime-target'
import {
  findActiveVisibleTabId,
  type TabBarItem
} from '@/components/tab-bar/model/tab-bar-item-model'
import { isCustomFeatureEnabled } from '../features'
import { publishedRows, subscribePublishedMenus } from '../host-menu/published-menus'
import { pairedBundle, usePendingEdits } from './bundle-actions'
import { sideBySide } from './bundle-order'
import { useShownHandoffLinks } from './use-bundles'
import { bundleOf, useSavedBundles, type Bundle } from './bundle-store'

export type BundleRole = {
  bundle: Bundle
  /** On the bundle's first slot, which draws the label too. */
  label?: { members: TabBarItem[]; closed: boolean }
  /** The slot holds the label alone. */
  tabHidden?: true
}

const roles = new WeakMap<TabBarItem, BundleRole>()
export const bundleRole = (item: TabBarItem): BundleRole | undefined => roles.get(item)

function entityIdOf(item: TabBarItem): string {
  return item.type === 'terminal' || item.type === 'browser' || item.type === 'editor'
    ? item.data.id
    : item.data.entityId
}

function arrange(
  items: TabBarItem[],
  bundleOfItem: (item: TabBarItem) => Bundle | undefined,
  closed: Record<string, true>,
  isActive: (item: TabBarItem) => boolean
): TabBarItem[] {
  const bundles = new Map<TabBarItem, Bundle>()
  for (const item of items) {
    roles.delete(item)
    const bundle = item.isPinned ? undefined : bundleOfItem(item)
    if (bundle) {
      bundles.set(item, bundle)
    }
  }
  if (bundles.size === 0) {
    return items
  }
  const ordered = sideBySide(items, (item) => bundles.get(item)?.id)
  return ordered.filter((item) => {
    const bundle = bundles.get(item)
    if (!bundle) {
      return true
    }
    const members = ordered.filter((other) => bundles.get(other)?.id === bundle.id)
    const isClosed = closed[bundle.id] === true
    const active = members.find(isActive)
    const first = isClosed ? (active ?? members[0]) : members[0]
    if (isClosed && item !== first) {
      return false
    }
    roles.set(item, {
      bundle,
      ...(item === first ? { label: { members, closed: isClosed } } : {}),
      ...(isClosed && !active ? { tabHidden: true as const } : {})
    })
    return true
  })
}

function useStripOpener(items: TabBarItem[], tabId: string | null): string | undefined {
  const links = useShownHandoffLinks()
  return useMemo(() => {
    const ids = new Set(items.map((item) => item.id))
    const seen = new Set<string>()
    let at = tabId ?? undefined
    while (at && !ids.has(at) && !seen.has(at)) {
      seen.add(at)
      at = links[at]
    }
    return at
  }, [items, links, tabId])
}

export function useBundleStripItems(
  items: TabBarItem[],
  worktreeId: string,
  active: Parameters<typeof findActiveVisibleTabId>[1]
): TabBarItem[] {
  const enabled = useAppStore((s) => isCustomFeatureEnabled('tab-bundle', s.settings))
  const saved = useSavedBundles()
  const paired = useWorktreeRuntimeTarget(worktreeId)?.kind === 'environment'
  const published = useSyncExternalStore(subscribePublishedMenus, publishedRows)
  const pending = usePendingEdits((s) => s.edits)
  const activeId = findActiveVisibleTabId(items, active)
  // A handoff in front rides in its opener's tab.
  const openerId = useStripOpener(items, active.activeTabId)
  return useMemo(
    () =>
      enabled
        ? arrange(
            items,
            (item) =>
              paired
                ? pairedBundle(published, pending, entityIdOf(item))
                : bundleOf(saved, entityIdOf(item)),
            saved.closed,
            (item) => item.id === activeId || item.id === openerId
          )
        : items,
    [enabled, items, paired, published, pending, saved, activeId, openerId]
  )
}
