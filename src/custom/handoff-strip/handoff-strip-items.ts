import { useMemo } from 'react'
import { useAppStore } from '@/store/index'
import type { TabBarItem } from '@/components/tab-bar/model/tab-bar-item-model'
import { useHandoffLinks } from '../handoff-links/use-handoff-links'
import type { HandoffLinks } from '../handoff-links/handoff-links-types'
import { isCustomFeatureEnabled } from '../features'
import { isProjectViewEnabled } from '../project-view/project-view-model'

/** Followed handoffs shown as a status dot right after a strip item, in strip order. */
const dotsAfter = new WeakMap<TabBarItem, TabBarItem[]>()
const NO_LINKS: HandoffLinks = {}

export function handoffDotsOf(item: TabBarItem): readonly TabBarItem[] | undefined {
  return dotsAfter.get(item)
}

/** Each followed handoff right after its opener; one that is not the active tab leaves the strip and
 *  rides on the item before it as a dot. A handoff whose opener is not on this strip stays a full tab. */
export function arrangeHandoffs(
  items: TabBarItem[],
  links: HandoffLinks,
  isActive: (item: TabBarItem) => boolean
): TabBarItem[] {
  const byKey = new Map<string, TabBarItem>()
  for (const item of items) {
    // Items outlive a rebuild (an activation keeps them): drop the last arrangement's dots.
    dotsAfter.delete(item)
    byKey.set(item.id, item)
    byKey.set(item.unifiedTabId, item)
  }
  const children = new Map<TabBarItem, TabBarItem[]>()
  const roots: TabBarItem[] = []
  for (const item of items) {
    const parent =
      item.type === 'terminal'
        ? byKey.get(links[item.id] ?? links[item.unifiedTabId] ?? '')
        : undefined
    if (parent && parent !== item) {
      children.set(parent, [...(children.get(parent) ?? []), item])
    } else {
      roots.push(item)
    }
  }
  if (children.size === 0) {
    return items
  }
  const full: TabBarItem[] = []
  const seen = new Set<TabBarItem>()
  const walk = (item: TabBarItem, nested: boolean): void => {
    if (seen.has(item)) {
      return
    }
    seen.add(item)
    const host = full.at(-1)
    if (nested && host && !isActive(item)) {
      dotsAfter.set(host, [...(dotsAfter.get(host) ?? []), item])
    } else {
      full.push(item)
    }
    for (const child of children.get(item) ?? []) {
      walk(child, true)
    }
  }
  for (const item of roots) {
    walk(item, false)
  }
  // A link cycle has no root: keep those tabs as plain tabs rather than dropping them.
  for (const item of items) {
    walk(item, false)
  }
  return full
}

/** Tab strip hook: in the project view, followed handoffs sit by their opener as status dots. */
export function useHandoffStripItems(
  items: TabBarItem[],
  activeTabId: string | null | undefined,
  activeTabType: string | undefined
): TabBarItem[] {
  const enabled = useAppStore(
    (s) => isProjectViewEnabled(s.settings) && isCustomFeatureEnabled('handoff-strip', s.settings)
  )
  const links = useHandoffLinks()
  return useMemo(() => {
    const terminalFront = activeTabType === 'terminal' || activeTabType === 'simulator'
    return arrangeHandoffs(
      items,
      enabled ? links : NO_LINKS,
      (item) => terminalFront && item.type === 'terminal' && item.id === activeTabId
    )
  }, [enabled, links, items, activeTabId, activeTabType])
}
