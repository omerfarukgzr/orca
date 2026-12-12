import React from 'react'
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent
} from '@dnd-kit/core'
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'

/** Auto-hide keeps the rail out while this attribute is on a rail node. */
export const RAIL_DRAGGING_ATTRIBUTE = 'data-custom-rail-dragging'

function SortableRailSlot({
  id,
  children
}: {
  id: string
  children: React.ReactNode
}): React.JSX.Element {
  const { setNodeRef, listeners, transform, transition, isDragging } = useSortable({ id })
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...{ [RAIL_DRAGGING_ATTRIBUTE]: isDragging ? '' : undefined }}
      className="flex"
      style={{
        // The rail is one column, so only the vertical offset moves.
        transform: transform ? `translate3d(0, ${transform.y}px, 0)` : undefined,
        transition,
        position: 'relative',
        zIndex: isDragging ? 1 : undefined
      }}
    >
      {children}
    </div>
  )
}

/** Rail buttons reordered by drag; a 5px move starts a drag so clicks and right-clicks stay clicks. */
export function SortableRailGroup({
  items,
  onMove
}: {
  items: readonly { key: string; node: React.ReactNode }[]
  onMove: (from: string, to: string) => void
}): React.JSX.Element {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))
  const onDragEnd = (event: DragEndEvent): void => {
    if (event.over && event.active.id !== event.over.id) {
      onMove(String(event.active.id), String(event.over.id))
    }
  }
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={items.map((item) => item.key)} strategy={verticalListSortingStrategy}>
        {items.map((item) => (
          <SortableRailSlot key={item.key} id={item.key}>
            {item.node}
          </SortableRailSlot>
        ))}
      </SortableContext>
    </DndContext>
  )
}
