// Dragging the sidebar's rows up and down. The rows stay put; a bar shows where the held one goes.
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  DndContext,
  DragOverlay,
  useDndContext,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragMoveEvent,
  type Modifier,
  type useDraggable
} from '@dnd-kit/core'
import { TabDragPointerSensor } from '@/components/tab-group/drag/tab-drag-pointer-sensor'
import { getDragPointer } from '@/components/tab-group/drag/tab-drag-pointer'
import { acquireWebviewsDragPassthrough } from '@/lib/browser/guest/webview-drag-passthrough'
import {
  cloneSidebarDragSource,
  isSidebarPointerDragBlocked
} from '@/lib/dom/worktree-sidebar-pointer-drag-dom'
import { bundleOfTab, canBundle, membersInOrder, placeTab } from '../tab-bundle/bundle-actions'
import { moveTabsBeside } from '../tab-bundle/bundle-order'
import { rowDropAt, type Dragged, type RegionLayout, type RowDrop } from './region-drop'

const SENSOR = { activationConstraint: { distance: 6 } }
/** A pointer this far beside the card has left it: a release there changes nothing. */
const OUTSIDE_PX = 48

/** A little to the right, so the bar and a group's name show beside the held row. */
const upAndDown: Modifier[] = [({ transform }) => ({ ...transform, x: 24 })]
const noTargets = (): [] => []

const LitName = createContext<string | null>(null)
/** The closed group a release now would put the row in. */
export const useLitName = (): string | null => useContext(LitName)

/** A press that may turn into a drag: not on the row's own buttons, not a finger's, not a right click. */
export const rowDragListener =
  (listeners: ReturnType<typeof useDraggable>['listeners']) =>
  (event: React.PointerEvent<HTMLElement>): void => {
    const name = event.currentTarget.hasAttribute('data-pv-bundle-name')
    if (
      event.pointerType !== 'touch' &&
      !event.ctrlKey &&
      (name || !isSidebarPointerDragBlocked(event.target, event.currentTarget))
    ) {
      listeners?.onPointerDown?.(event)
    }
  }

const isDragged = (value: unknown): value is Dragged =>
  typeof value === 'object' &&
  value !== null &&
  'kind' in value &&
  (value.kind === 'tab' || value.kind === 'bundle')

/** The bar's places are kept from the area's own top left, so they hold while the sidebar scrolls. */
function dropUnder(
  event: DragMoveEvent | DragEndEvent,
  layout: RegionLayout,
  area: HTMLElement | null
): RowDrop | null {
  const pointer = getDragPointer(event)
  const dragged = event.active.data.current
  if (!area || !pointer || !isDragged(dragged)) {
    return null
  }
  const box = area.getBoundingClientRect()
  if (pointer.x < box.left - OUTSIDE_PX || pointer.x > box.right + OUTSIDE_PX) {
    return null
  }
  const spanOf = (selector: string) => {
    const rect = area.querySelector(selector)?.getBoundingClientRect()
    return (
      rect && { top: rect.top - box.top, bottom: rect.bottom - box.top, left: rect.left - box.left }
    )
  }
  const drop = rowDropAt(layout, dragged, pointer.y - box.top, {
    row: (id) => spanOf(`[data-pv-tab="${CSS.escape(id)}"]`),
    name: (id) => spanOf(`[data-pv-bundle="${CSS.escape(id)}"] > [data-pv-bundle-name]`)
  })
  const refused =
    dragged.kind === 'tab' &&
    drop !== null &&
    !drop.orderOnly &&
    drop.bundle?.id !== bundleOfTab(dragged.tab)?.id &&
    !canBundle(dragged.tab)
  return refused ? null : drop
}

const sameDrop = (a: RowDrop | null, b: RowDrop | null): boolean =>
  a?.bundle?.id === b?.bundle?.id &&
  a?.line?.y === b?.line?.y &&
  a?.line?.left === b?.line?.left &&
  (a === null) === (b === null)

function commit(
  dragged: Dragged,
  { bundle, place, orderOnly }: RowDrop,
  layout: RegionLayout
): void {
  if (dragged.kind === 'tab') {
    const { tab } = dragged
    if (orderOnly) {
      moveTabsBeside([tab.id], tab.groupId, place.tabId, place.side)
    } else {
      placeTab(tab, bundle, place)
    }
    return
  }
  const own = layout.sections.find((section) => section.bundle?.id === dragged.bundle.id)
  if (own) {
    const { groupId } = own.members[0]
    moveTabsBeside(membersInOrder(groupId, dragged.bundle.id), groupId, place.tabId, place.side)
  }
}

/** Keys and focus go back where they were once the row is let go. */
function useDragHold(): { hold: () => void; release: () => void } {
  const held = useRef<(() => void) | null>(null)
  const release = useCallback(() => {
    held.current?.()
    held.current = null
  }, [])
  useEffect(() => release, [release])
  const hold = useCallback(() => {
    release()
    const letGuests = acquireWebviewsDragPassthrough()
    const focused = document.activeElement
    // A focused terminal would keep the Escape that cancels the drag.
    if (focused instanceof HTMLElement && focused !== document.body) {
      focused.blur()
    }
    held.current = () => {
      letGuests()
      if (focused instanceof HTMLElement && document.activeElement === document.body) {
        focused.focus({ preventScroll: true })
      }
    }
  }, [release])
  return { hold, release }
}

export function RowDragArea({
  layout,
  children
}: {
  layout: RegionLayout
  children: React.ReactNode
}): React.JSX.Element {
  const area = useRef<HTMLDivElement | null>(null)
  const [drop, setDrop] = useState<RowDrop | null>(null)
  const { hold, release } = useDragHold()
  const sensors = useSensors(useSensor(TabDragPointerSensor, SENSOR))
  const end = (): void => {
    setDrop(null)
    release()
  }
  // Only while there is more of this card that way; the card must stay drawn for the drag to live.
  const canScroll = (scroller: Element): boolean => {
    const [box, view] = [area.current?.getBoundingClientRect(), scroller.getBoundingClientRect()]
    return box !== undefined && (box.top < view.top || box.bottom > view.bottom)
  }
  return (
    <DndContext
      sensors={sensors}
      modifiers={upAndDown}
      collisionDetection={noTargets}
      autoScroll={{ canScroll }}
      onDragStart={hold}
      onDragMove={(event) => {
        const next = dropUnder(event, layout, area.current)
        setDrop((shown) => (sameDrop(shown, next) ? shown : next))
      }}
      onDragEnd={(event) => {
        const last = dropUnder(event, layout, area.current)
        const dragged = event.active.data.current
        end()
        if (last && isDragged(dragged)) {
          commit(dragged, last, layout)
        }
      }}
      onDragCancel={end}
    >
      <LitName.Provider value={drop && !drop.line ? (drop.bundle?.id ?? null) : null}>
        <div ref={area} className="relative flex flex-col gap-px">
          {children}
          {drop?.line ? (
            <span
              aria-hidden
              data-pv-drop-line={drop.line.left === null ? 'outside' : 'inside'}
              style={{
                top: drop.line.y,
                left: drop.line.left ?? 0,
                ...(drop.line.left !== null && drop.bundle
                  ? { background: drop.bundle.color }
                  : undefined)
              }}
            />
          ) : null}
        </div>
      </LitName.Provider>
      <HeldRow />
    </DndContext>
  )
}

function HeldRow(): React.JSX.Element {
  const { activeNode } = useDndContext()
  const fill = useCallback(
    (node: HTMLDivElement | null) => {
      if (node && activeNode) {
        const copy = cloneSidebarDragSource(activeNode, ['data-pv-tab', 'data-pv-bundle'])
        copy.removeAttribute('data-pv-dragging')
        node.replaceChildren(copy)
      }
    },
    [activeNode]
  )
  return createPortal(
    <DragOverlay className="pointer-events-none" dropAnimation={null} zIndex={999}>
      {activeNode ? <div ref={fill} data-pv-held="" aria-hidden inert /> : null}
    </DragOverlay>,
    document.body
  )
}
