// Dragging with bundles: where a tab joins, where it stays out, and moving a whole bundle by its label.
import type { DragEndEvent, DragMoveEvent, DragOverEvent } from '@dnd-kit/core'
import { create } from 'zustand'
import { useAppStore } from '@/store/index'
import {
  isTabDragData,
  type TabDragItemData
} from '../../renderer/src/components/tab-group/drag/tab-drag-data'
import type { HoveredTabInsertion } from '../../renderer/src/components/tab-group/drag/tab-insertion'
import { findTab, moveBundle, moveToBundle } from './bundle-order'
import { bundleOf, useBundleStore } from './bundle-store'

type DragEvent = DragMoveEvent | DragOverEvent | DragEndEvent
type Insertion = HoveredTabInsertion & { unifiedTabId: string }

export type BundleDragData = { kind: 'bundle'; bundleId: string; groupId: string }
/** The label takes tab drops as its bundle's first tab; `ids` are all of them, hidden ones too. */
export type BundleLabelDropData = TabDragItemData & {
  bundleLabel: { id: string; closed: boolean; first: string; last: string }
}

/** Share of a label, on each side, that still means beside the bundle. */
const LABEL_EDGE = 0.2

/** What a release now would do: the bundle joined, and whether over its label; null joins none. */
export const useBundleDrop = create<{ joins: string | null; onLabel: boolean }>(() => ({
  joins: null,
  onLabel: false
}))

const isBundleDrag = (value: unknown): value is BundleDragData =>
  typeof value === 'object' && value !== null && 'kind' in value && value.kind === 'bundle'

const isLabelDrop = (data: TabDragItemData): data is BundleLabelDropData => 'bundleLabel' in data

const labelOf = (data: TabDragItemData): BundleLabelDropData['bundleLabel'] | undefined =>
  isLabelDrop(data) ? data.bundleLabel : undefined

function bundleIdOfTab(tabId: string): string | null {
  const tab = findTab(tabId)
  return tab && !tab.isPinned
    ? (bundleOf(useBundleStore.getState(), tab.entityId)?.id ?? null)
    : null
}

function membersInOrder(groupId: string, bundleId: string): string[] {
  const group = Object.values(useAppStore.getState().groupsByWorktree)
    .flat()
    .find((candidate) => candidate.id === groupId)
  return (group?.tabOrder ?? []).filter((id) => bundleIdOfTab(id) === bundleId)
}

const visibleIdOf = (tabId: string): string => {
  const tab = findTab(tabId)
  return tab && (tab.contentType === 'terminal' || tab.contentType === 'browser')
    ? tab.entityId
    : tabId
}

function shareAcross(event: DragEvent, x: number): number {
  const rect = event.over?.rect
  return rect ? (x - rect.left) / Math.max(1, rect.width) : 0
}

/** Null: not a case of ours. Otherwise the insertion, `none` for a place that takes no drop. */
export function bundleInsertion(event: DragEvent, x: number): Insertion | 'none' | null {
  const over = event.over?.data.current
  const active = event.active.data.current
  if (!isTabDragData(over)) {
    return isBundleDrag(active) ? 'none' : null
  }
  const label = labelOf(over)
  const share = shareAcross(event, x)
  if (isBundleDrag(active)) {
    const target = label?.id ?? bundleIdOfTab(over.unifiedTabId)
    if (over.groupId !== active.groupId || target === active.bundleId) {
      return 'none'
    }
    // Never into another bundle: the nearer end of it.
    const members = target ? membersInOrder(over.groupId, target) : [over.unifiedTabId]
    const at = label ? 0 : members.indexOf(over.unifiedTabId)
    const side = over.fixedFirst || (at + share) / (label?.closed ? 1 : members.length) > 0.5
    const anchor = side ? members.at(-1) : members[0]
    return anchor
      ? {
          groupId: over.groupId,
          visibleTabId: label?.closed ? over.visibleTabId : visibleIdOf(anchor),
          unifiedTabId: anchor,
          side: side ? 'right' : 'left'
        }
      : 'none'
  }
  if (!label || !isTabDragData(active)) {
    return null
  }
  const after = label.closed && share > 1 - LABEL_EDGE
  return {
    groupId: over.groupId,
    activeVisibleTabId: active.visibleTabId,
    visibleTabId: over.visibleTabId,
    unifiedTabId: after ? label.last : label.first,
    side: after ? 'right' : 'left'
  }
}

/** Between two tabs of a bundle is inside it; at its ends a tab stays what it was. */
function bundleJoined(event: DragEvent, insertion: Insertion, x: number): string | null {
  const over = event.over?.data.current
  const active = event.active.data.current
  if (!isTabDragData(over) || !isTabDragData(active) || active.isPinned) {
    return null
  }
  const label = labelOf(over)
  if (label) {
    const share = shareAcross(event, x)
    const beside = share < LABEL_EDGE || (label.closed && share > 1 - LABEL_EDGE)
    return beside ? null : label.id
  }
  const bundleId = bundleIdOfTab(insertion.unifiedTabId)
  if (!bundleId) {
    return null
  }
  if (bundleIdOfTab(active.unifiedTabId) === bundleId) {
    return bundleId
  }
  if (useBundleStore.getState().closed[bundleId]) {
    return null
  }
  const members = membersInOrder(insertion.groupId, bundleId)
  const at = members.indexOf(insertion.unifiedTabId) + (insertion.side === 'right' ? 1 : 0)
  return at > 0 && at < members.length ? bundleId : null
}

let pending: { event: DragEvent; insertion: Insertion; joins: string | null } | null = null

/** Called with every resolved insertion, so what is drawn is what a release does. */
export function noteBundleDrop(event: DragEvent, insertion: Insertion | null, x: number): void {
  const joins = insertion && bundleJoined(event, insertion, x)
  pending = insertion && { event, insertion, joins }
  const over = event.over?.data.current
  const onLabel = joins !== null && isTabDragData(over) && labelOf(over) !== undefined
  const shown = useBundleDrop.getState()
  if (shown.joins !== joins || shown.onLabel !== onLabel) {
    showBundleDrop(joins, onLabel)
  }
}

function showBundleDrop(joins: string | null, onLabel: boolean): void {
  useBundleDrop.setState({ joins, onLabel })
  const color = joins ? useBundleStore.getState().bundles[joins]?.color : undefined
  const { style } = document.documentElement
  if (color) {
    style.setProperty('--bundle-drop', color)
  } else {
    style.removeProperty('--bundle-drop')
  }
}

export function forgetBundleDrop(): void {
  pending = null
  if (useBundleDrop.getState().joins) {
    showBundleDrop(null, false)
  }
}

/** A bundle's own drag: true when this event belongs to one. */
export function isBundleDragEvent(event: { active: DragEvent['active'] }): boolean {
  return isBundleDrag(event.active.data.current)
}

/** At drag end, in the same commit that draws the move. */
export function commitBundleDrop(): void {
  const drop = pending
  forgetBundleDrop()
  if (!drop) {
    return
  }
  const active = drop.event.active.data.current
  const { insertion, joins } = drop
  if (isBundleDrag(active)) {
    moveBundle(active.bundleId, active.groupId, insertion.unifiedTabId, insertion.side)
  } else if (isTabDragData(active) && !active.isPinned) {
    moveToBundle(active.unifiedTabId, joins)
  }
}
