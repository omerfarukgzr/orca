import { useCallback, useState } from 'react'
import type { DragEndEvent, DragMoveEvent, DragOverEvent } from '@dnd-kit/core'
import type { TabDragItemData } from './tab-drag-data'
import { collisionVisibleBounds } from './tab-drag-collision'
import {
  bundleInsertion,
  forgetBundleDrop,
  noteBundleDrop
} from '../../../../../custom/tab-bundle/bundle-drag' // CUSTOM-HOOK: tab-bundle

// Keep tabs anchored and draw the insertion bar on the hovered tab’s before/after edge.
export type HoveredTabInsertion = {
  activeVisibleTabId?: string
  groupId: string
  visibleTabId: string
  side: 'left' | 'right'
  /** CUSTOM-HOOK: tab-bundle, a drop into a tab's own bundle or one that changes its bundle. */
  bundled?: 'stays' | 'changes'
  /** Set when the target edge is scrolled out of the strip, where a tab's own bar can't be seen. */
  clippedEdge?: 'left' | 'right'
}

type TabIndicatorEdge = {
  visibleTabId: string
  side: 'left' | 'right'
}

export function resolveTabInsertion(
  event: DragMoveEvent | DragOverEvent | DragEndEvent,
  isTabDragData: (value: unknown) => value is TabDragItemData,
  getDragCenter: (event: DragMoveEvent | DragOverEvent | DragEndEvent) => {
    x: number
    y: number
  } | null
): (HoveredTabInsertion & { unifiedTabId: string }) | null {
  const overData = event.over?.data.current
  const activeData = event.active.data.current
  // CUSTOM-HOOK: tab-bundle
  const pointer = getDragCenter(event)
  const bundled = pointer && bundleInsertion(event, pointer.x)
  if (bundled) {
    return bundled === 'none' ? null : bundled
  }
  if (!event.over || !isTabDragData(activeData) || !isTabDragData(overData)) {
    return null
  }
  if (activeData.unifiedTabId === overData.unifiedTabId) {
    return null
  }
  const center = getDragCenter(event)
  if (!center) {
    return null
  }
  const overId = event.over.id
  const visible = collisionVisibleBounds(
    event.collisions?.find((collision) => collision.id === overId)
  )
  const rect = visible?.rect ?? event.over.rect
  const midpoint = rect.left + rect.width / 2
  const side = center.x < midpoint && !overData.fixedFirst ? 'left' : 'right'
  const clamp = overData.fixedFirst
    ? !activeData.isPinned
    : !!activeData.isPinned !== !!overData.isPinned
  const edge = clamp ? overData.pinEdge?.() : undefined
  if (edge?.unifiedTabId === activeData.unifiedTabId) {
    return null
  }
  const clipped = side === 'left' ? visible?.clippedLeft : visible?.clippedRight
  return {
    groupId: overData.groupId,
    activeVisibleTabId: activeData.visibleTabId,
    visibleTabId: edge?.visibleTabId ?? overData.visibleTabId,
    unifiedTabId: edge?.unifiedTabId ?? overData.unifiedTabId,
    side: edge?.side ?? side,
    clippedEdge: !edge && clipped ? side : undefined
  }
}

export function resolveTabIndicatorEdges(
  orderedVisibleTabIds: string[],
  hoveredTabInsertion: HoveredTabInsertion | null
): TabIndicatorEdge[] {
  if (!hoveredTabInsertion || orderedVisibleTabIds.length === 0) {
    return []
  }

  const hoveredIndex = orderedVisibleTabIds.indexOf(hoveredTabInsertion.visibleTabId)
  if (hoveredIndex === -1) {
    return []
  }

  const insertionIndex = hoveredIndex + (hoveredTabInsertion.side === 'right' ? 1 : 0)
  const active = hoveredTabInsertion.activeVisibleTabId
  // CUSTOM-HOOK: tab-bundle, the bar shows a change of bundle even where the order stays the same.
  const { bundled } = hoveredTabInsertion
  if (
    active &&
    bundled !== 'changes' &&
    (orderedVisibleTabIds[insertionIndex] === active ||
      orderedVisibleTabIds[insertionIndex - 1] === active)
  ) {
    return []
  }
  // CUSTOM-HOOK: tab-bundle, at the hovered tab itself; the next tab's edge may be another bundle's.
  if (bundled) {
    return [{ visibleTabId: hoveredTabInsertion.visibleTabId, side: hoveredTabInsertion.side }]
  }
  if (insertionIndex < orderedVisibleTabIds.length) {
    return [{ visibleTabId: orderedVisibleTabIds[insertionIndex]!, side: 'left' }]
  }
  return [{ visibleTabId: orderedVisibleTabIds[insertionIndex - 1]!, side: 'right' }]
}

function equal(a: HoveredTabInsertion | null, b: HoveredTabInsertion | null): boolean {
  if (a === b) {
    return true
  }
  return (
    a !== null &&
    b !== null &&
    a.groupId === b.groupId &&
    a.activeVisibleTabId === b.activeVisibleTabId &&
    a.visibleTabId === b.visibleTabId &&
    a.side === b.side &&
    a.clippedEdge === b.clippedEdge &&
    a.bundled === b.bundled // CUSTOM-HOOK: tab-bundle
  )
}

export function useHoveredTabInsertion(
  isTabDragData: (value: unknown) => value is TabDragItemData,
  getDragCenter: (event: DragMoveEvent | DragOverEvent) => { x: number; y: number } | null
): {
  hoveredTabInsertion: HoveredTabInsertion | null
  update: (event: DragMoveEvent | DragOverEvent) => void
  clear: () => void
} {
  const [hoveredTabInsertion, setHoveredTabInsertion] = useState<HoveredTabInsertion | null>(null)
  const update = useCallback(
    (event: DragMoveEvent | DragOverEvent) => {
      const resolved = resolveTabInsertion(event, isTabDragData, getDragCenter)
      const next = noteBundleDrop(event, resolved, getDragCenter(event)?.x ?? 0) // CUSTOM-HOOK: tab-bundle
      setHoveredTabInsertion((prev) => (equal(prev, next) ? prev : next))
    },
    [isTabDragData, getDragCenter]
  )
  const clear = useCallback(() => {
    forgetBundleDrop() // CUSTOM-HOOK: tab-bundle
    setHoveredTabInsertion(null)
  }, [])
  return { hoveredTabInsertion, update, clear }
}
