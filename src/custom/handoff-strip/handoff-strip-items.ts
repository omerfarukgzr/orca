import { useId, useLayoutEffect, useMemo, useSyncExternalStore } from 'react'
import { useAppStore } from '@/store/index'
import type { TabBarItem } from '@/components/tab-bar/model/tab-bar-item-model'
import type { TerminalTab } from '../../shared/workspace-layout/terminal-tab-types'
import { useShownHandoffLinks } from '../tab-bundle/use-bundles'
import type { HandoffLinks } from '../handoff-links/handoff-links-types'
import { isCustomFeatureEnabled } from '../features'
import { isProjectViewEnabled } from '../project-view/project-view-model'

/** One opener and every followed handoff under it (grandchildren too), in strip order. */
export type HandoffCapsule = {
  openerId: string
  members: TerminalTab[]
}

/** The opener tab carries the capsule; activeId names the handoff open in the pane, if any. */
export type HandoffRole = {
  role: 'opener'
  capsule: HandoffCapsule
  activeId?: string
}

export type HandoffArrangement = {
  items: TabBarItem[]
  roles: ReadonlyMap<string, HandoffRole>
}

const NO_LINKS: HandoffLinks = {}

/** Followed handoffs leave the strip and ride inside their opener's tab as a capsule; the open one (if any) is
 *  marked in that capsule's list instead of getting a tab of its own. A handoff whose opener is not on this strip
 *  stays a plain tab. */
export function arrangeHandoffs(
  items: TabBarItem[],
  links: HandoffLinks,
  isActive: (item: TabBarItem) => boolean
): HandoffArrangement {
  const roles = new Map<string, HandoffRole>()
  const byKey = new Map<string, TabBarItem>()
  for (const item of items) {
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
    if (parent && parent !== item && parent.type === 'terminal') {
      children.set(parent, [...(children.get(parent) ?? []), item])
    } else {
      roots.push(item)
    }
  }
  if (children.size === 0) {
    return { items, roles }
  }
  const full: TabBarItem[] = []
  const seen = new Set<TabBarItem>()
  const collect = (item: TabBarItem, into: TabBarItem[]): void => {
    for (const child of children.get(item) ?? []) {
      if (!seen.has(child)) {
        seen.add(child)
        into.push(child)
        collect(child, into)
      }
    }
  }
  const place = (item: TabBarItem): void => {
    if (seen.has(item)) {
      return
    }
    seen.add(item)
    full.push(item)
    const members: TabBarItem[] = []
    collect(item, members)
    if (members.length === 0) {
      return
    }
    const capsule: HandoffCapsule = {
      openerId: item.id,
      members: members.flatMap((m) => (m.type === 'terminal' ? [m.data] : []))
    }
    roles.set(item.id, {
      role: 'opener',
      capsule,
      activeId: members.find(isActive)?.id
    })
  }
  for (const item of roots) {
    place(item)
  }
  // A link cycle has no root: keep those tabs as plain tabs rather than dropping them.
  for (const item of items) {
    place(item)
  }
  return { items: full, roles }
}

// Roles reach the tabs through a small store: a tab row renders deep inside the strip and may be memoized.
const rolesByStrip = new Map<string, ReadonlyMap<string, HandoffRole>>()
const roleListeners = new Set<() => void>()

function publishRoles(strip: string, roles: ReadonlyMap<string, HandoffRole> | null): void {
  if (roles && roles.size > 0) {
    rolesByStrip.set(strip, roles)
  } else if (!rolesByStrip.delete(strip)) {
    return
  }
  for (const listener of roleListeners) {
    listener()
  }
}

function subscribeRoles(listener: () => void): () => void {
  roleListeners.add(listener)
  return () => roleListeners.delete(listener)
}

function readRole(tabId: string): HandoffRole | undefined {
  for (const roles of rolesByStrip.values()) {
    const role = roles.get(tabId)
    if (role) {
      return role
    }
  }
  return undefined
}

/** The tab's place in a handoff capsule, or undefined for a plain tab. */
export function useHandoffRole(tabId: string): HandoffRole | undefined {
  // Read inside the snapshot: React Compiler would cache a plain readRole(tabId) call on tabId alone.
  return useSyncExternalStore(subscribeRoles, () => readRole(tabId))
}

/** The strip tab that a handoff rides in, found by the handoff's own tab id. */
export function useCapsuleOpener(isMember: (tabId: string) => boolean): string | undefined {
  return useSyncExternalStore(subscribeRoles, () => {
    for (const roles of rolesByStrip.values()) {
      for (const { capsule } of roles.values()) {
        if (capsule.members.some((member) => isMember(member.id))) {
          return capsule.openerId
        }
      }
    }
    return undefined
  })
}

/** Tab strip hook: in the project view, followed handoffs ride inside their opener's tab. */
export function useHandoffStripItems(
  items: TabBarItem[],
  activeTabId: string | null | undefined,
  activeTabType: string | undefined
): TabBarItem[] {
  const enabled = useAppStore(
    (s) => isProjectViewEnabled(s.settings) && isCustomFeatureEnabled('handoff-strip', s.settings)
  )
  const links = useShownHandoffLinks()
  const strip = useId()
  const arrangement = useMemo(() => {
    const terminalFront = activeTabType === 'terminal' || activeTabType === 'simulator'
    return arrangeHandoffs(
      items,
      enabled ? links : NO_LINKS,
      (item) => terminalFront && item.type === 'terminal' && item.id === activeTabId
    )
  }, [enabled, links, items, activeTabId, activeTabType])
  useLayoutEffect(() => publishRoles(strip, arrangement.roles), [strip, arrangement])
  useLayoutEffect(() => () => publishRoles(strip, null), [strip])
  return arrangement.items
}
