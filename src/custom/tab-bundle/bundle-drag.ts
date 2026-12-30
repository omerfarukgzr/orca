// Dragging with bundles: where a tab joins, where it stays out, and moving a whole bundle by its label.
import type { DragEndEvent, DragMoveEvent, DragOverEvent } from '@dnd-kit/core'
import { create } from 'zustand'
import {
  isTabDragData,
  type TabDragItemData
} from '../../renderer/src/components/tab-group/drag/tab-drag-data'
import type { HoveredTabInsertion } from '../../renderer/src/components/tab-group/drag/tab-insertion'
import { bundleOfTab, membersInOrder, moveToBundle } from './bundle-actions'
import { findTab, moveTabsBeside } from './bundle-order'
import type { Bundle } from './bundle-store'

type DragEvent = DragMoveEvent | DragOverEvent | DragEndEvent
type Insertion = HoveredTabInsertion & { unifiedTabId: string }

export type BundleDragData = { kind: 'bundle'; bundleId: string; groupId: string }
/** The label takes tab drops as its bundle's first tab; `alone` when no tab of the bundle is drawn. */
export type BundleLabelDropData = TabDragItemData & {
  bundleLabel: { bundle: Bundle; closed: boolean; alone: boolean; first: string; last: string }
}

/** Share of a label, on each side, that still means beside the bundle. */
const LABEL_EDGE = 0.2
/** Wider than the gap between two tabs: this far past the bundle's last tab is after it. */
const PAST_END_PX = 8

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

const bundleOfTabId = (tabId: string): Bundle | null => bundleOfTab(findTab(tabId)) ?? null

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

function isPastEnd(event: DragEvent, x: number): boolean {
  const rect = event.over?.rect
  return rect !== undefined && x > rect.right + PAST_END_PX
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
    const target = label?.bundle.id ?? bundleOfTabId(over.unifiedTabId)?.id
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
          visibleTabId: label?.alone ? over.visibleTabId : visibleIdOf(anchor),
          unifiedTabId: anchor,
          side: side ? 'right' : 'left'
        }
      : 'none'
  }
  if (!isTabDragData(active)) {
    return null
  }
  // The strip of a project also carries its other worktrees' tabs; a tab stays in its own.
  if (over.worktreeId !== active.worktreeId) {
    return 'none'
  }
  if (!label) {
    // Its own place, past its end: the last tab of the strip steps out of its bundle there.
    return active.unifiedTabId === over.unifiedTabId && isPastEnd(event, x)
      ? {
          groupId: over.groupId,
          activeVisibleTabId: active.visibleTabId,
          visibleTabId: over.visibleTabId,
          unifiedTabId: over.unifiedTabId,
          side: 'right'
        }
      : null
  }
  const after = label.alone && share > 1 - LABEL_EDGE
  return {
    groupId: over.groupId,
    activeVisibleTabId: active.visibleTabId,
    visibleTabId: over.visibleTabId,
    unifiedTabId: after ? label.last : label.first,
    side: after ? 'right' : 'left'
  }
}

/** On any tab of a bundle is inside it, whichever half; so is its name, but for the edges. */
function bundleJoined(event: DragEvent, x: number): Bundle | null {
  const over = event.over?.data.current
  const active = event.active.data.current
  if (!isTabDragData(over) || !isTabDragData(active) || active.isPinned) {
    return null
  }
  const label = labelOf(over)
  if (label) {
    const share = shareAcross(event, x)
    const beside = share < LABEL_EDGE || (label.alone && share > 1 - LABEL_EDGE)
    return beside ? null : label.bundle
  }
  return isPastEnd(event, x) ? null : bundleOfTabId(over.unifiedTabId)
}

let pending: { event: DragEvent; insertion: Insertion; joins: Bundle | null } | null = null

/** Called with every resolved insertion, so what is drawn is what a release does. Returns it as the strip
 *  draws it. */
export function noteBundleDrop(
  event: DragEvent,
  insertion: Insertion | null,
  x: number
): HoveredTabInsertion | null {
  const joins = insertion && bundleJoined(event, x)
  pending = insertion && { event, insertion, joins }
  const over = event.over?.data.current
  const onLabel = joins !== null && isTabDragData(over) && labelOf(over) !== undefined
  const shown = useBundleDrop.getState()
  if (shown.joins !== (joins?.id ?? null) || shown.onLabel !== onLabel) {
    showBundleDrop(joins, onLabel)
  }
  const active = event.active.data.current
  if (!insertion || !isTabDragData(active) || active.isPinned) {
    return insertion
  }
  const changes = bundleOfTabId(active.unifiedTabId)?.id !== joins?.id
  return joins || changes ? { ...insertion, bundled: changes ? 'changes' : 'stays' } : insertion
}

function showBundleDrop(bundle: Bundle | null, onLabel: boolean): void {
  useBundleDrop.setState({ joins: bundle?.id ?? null, onLabel })
  const { style } = document.documentElement
  if (bundle) {
    style.setProperty('--bundle-drop', bundle.color)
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
    const members = membersInOrder(active.groupId, active.bundleId)
    moveTabsBeside(members, active.groupId, insertion.unifiedTabId, insertion.side)
  } else if (isTabDragData(active) && !active.isPinned) {
    moveToBundle(active.unifiedTabId, joins, {
      tabId: insertion.unifiedTabId,
      side: insertion.side
    })
  }
}
