// A region's rows, cut into the project's tab groups; the group's name opens, closes, moves and names it.
import React from 'react'
import { useDraggable } from '@dnd-kit/core'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { keepPaneFocusPressProps } from '@/lib/overlay-interaction/focus-keeping-press'
import type { Tab } from '../../shared/workspace-layout/tab-groups/tab-types'
import { BundleMenu, BundleNameInput, colorVar } from '../tab-bundle/BundleMenu'
import { RowTabId } from '../tab-bundle/BundleTabMenuItems'
import {
  isRenaming,
  sidebarSurface,
  toggleBundle,
  useBundleStore,
  type Bundle
} from '../tab-bundle/bundle-store'
import type { FoldableHandoffRow } from './handoff-fold'
import { HandoffBranch } from './HandoffBranch'
import { WorktreeRows } from './ProjectHeaderShell'
import { SpeakingMark } from '../speaking-tab/SpeakingMark'
import { closeProjectTab } from './project-view-actions'
import type { RegionSection } from './region-bundles'
import type { Dragged, RegionLayout } from './region-drop'
import { RowDragArea, rowDragListener, useLitName } from './RowDragArea'
import '../tab-bundle/tab-bundle.css'

type RenderRow = (row: FoldableHandoffRow) => React.ReactNode

export function RegionRows({
  layout,
  speakingBundle,
  renderRow
}: {
  layout: RegionLayout
  /** The closed group that holds the session being read aloud. */
  speakingBundle?: string
  renderRow: RenderRow
}): React.JSX.Element {
  return (
    <RowDragArea layout={layout}>
      {layout.sections.map((section) => {
        const { bundle } = section
        const rows = section.rows.map((row) => (
          <DraggableRow key={row.tab.id} row={row}>
            {renderRow(row)}
          </DraggableRow>
        ))
        return bundle ? (
          <BundleSection
            key={bundle.id}
            bundle={bundle}
            section={section}
            speaks={bundle.id === speakingBundle}
          >
            {rows}
          </BundleSection>
        ) : (
          rows
        )
      })}
    </RowDragArea>
  )
}

function DraggableRow({
  row: { tab, depth, last },
  children
}: {
  row: FoldableHandoffRow
  children: React.ReactNode
}): React.JSX.Element {
  const data: Dragged = { kind: 'tab', tab }
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: `pv-row:${tab.id}`, data })
  return (
    <HandoffBranch depth={depth} last={last}>
      <div
        ref={setNodeRef}
        data-pv-tab={tab.id}
        data-pv-dragging={isDragging ? '' : undefined}
        // Why capture: an agent's row keeps the press to itself.
        onPointerDownCapture={rowDragListener(listeners)}
      >
        <RowTabId.Provider value={tab.id}>
          <WorktreeRows worktreeId={tab.worktreeId}>{children}</WorktreeRows>
        </RowTabId.Provider>
      </div>
    </HandoffBranch>
  )
}

function BundleSection({
  bundle,
  section: { members, closed },
  speaks,
  children
}: {
  bundle: Bundle
  section: RegionSection
  speaks: boolean
  children: React.ReactNode[]
}): React.JSX.Element {
  const surface = sidebarSurface(members[0])
  const renaming = useBundleStore((s) => isRenaming(s, bundle.id, surface))
  const lit = useLitName() === bundle.id
  const data: Dragged = { kind: 'bundle', bundle }
  const { setNodeRef, listeners, isDragging } = useDraggable({
    id: `pv-bundle:${bundle.id}`,
    data,
    disabled: renaming
  })
  const { worktreeId, groupId } = members[0]
  const Chevron = closed ? ChevronRight : ChevronDown
  const closeTabs = (): void =>
    members.forEach((tab: Tab) => closeProjectTab(tab.worktreeId, tab.id))
  return (
    <div
      ref={setNodeRef}
      data-pv-bundle={bundle.id}
      data-pv-dragging={isDragging ? '' : undefined}
      style={colorVar(bundle.color)}
    >
      <BundleMenu
        bundle={bundle}
        worktreeId={worktreeId}
        groupId={groupId}
        at={surface}
        onCloseTabs={closeTabs}
      >
        <div
          data-pv-bundle-name=""
          onPointerDownCapture={renaming ? undefined : rowDragListener(listeners)}
        >
          {renaming ? (
            <span data-bundle-label={bundle.id}>
              <BundleNameInput bundle={bundle} worktreeId={worktreeId} />
            </span>
          ) : (
            <button
              type="button"
              aria-expanded={!closed}
              aria-label={`${bundle.name}, ${members.length} sekme`}
              {...keepPaneFocusPressProps}
              onClick={() => toggleBundle(bundle.id, 'sidebarClosed')}
            >
              <span data-bundle-label={bundle.id} data-bundle-joins={lit ? '' : undefined}>
                <span>
                  <span className="truncate">{bundle.name}</span>
                  {closed ? (
                    <span className="tabular-nums opacity-75">{members.length}</span>
                  ) : null}
                  {speaks ? <SpeakingMark className="text-inherit" /> : null}
                </span>
              </span>
              <Chevron className="size-3" />
            </button>
          )}
        </div>
      </BundleMenu>
      {children.length > 0 ? <div data-pv-bundle-rows="">{children}</div> : null}
    </div>
  )
}
