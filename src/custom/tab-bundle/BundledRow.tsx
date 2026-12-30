// One strip slot of a bundle: its label before the first tab, the bundle's color under every tab.
import React, { createContext, useContext } from 'react'
import { useDraggable, useDroppable } from '@dnd-kit/core'
import type { DropIndicator } from '@/components/tab-bar/strip/drop-indicator'
import type { TabBarItem } from '@/components/tab-bar/model/tab-bar-item-model'
import type { TabBarItemActions } from '@/components/tab-bar/model/use-tab-bar-item-actions'
import { projectStripOwner } from '../project-view/project-strip'
import { SpeakingMark, useSpeakingInStrip } from '../speaking-tab/SpeakingMark'
import { useBundleDrop, type BundleDragData, type BundleLabelDropData } from './bundle-drag'
import { BundleMenu, BundleNameInput, colorVar } from './BundleMenu'
import { isRenaming, toggleBundle, useBundleStore, type Bundle } from './bundle-store'
import type { BundleRole } from './bundle-strip-items'
import './tab-bundle.css'

const BundleColor = createContext<string | null>(null)

/** Tab slot hook: the slot of a bundle's tab carries its color. */
export function useBundleSlotProps(): {
  'data-bundle-member'?: ''
  style?: React.CSSProperties
} {
  const color = useContext(BundleColor)
  return color ? { 'data-bundle-member': '', style: colorVar(color) } : {}
}

function closeTab(item: TabBarItem, actions: TabBarItemActions): void {
  if (item.type === 'browser') {
    actions.closeBrowserTab(item.id)
  } else if (item.type === 'editor') {
    actions.closeFile(item.id)
  } else {
    actions.close(item.id)
  }
}

function BundleLabel({
  bundle,
  label,
  item,
  worktreeId,
  groupId,
  line,
  tabHidden,
  actions
}: {
  bundle: Bundle
  label: NonNullable<BundleRole['label']>
  item: TabBarItem
  worktreeId: string
  groupId: string
  line: DropIndicator
  /** The bundle is closed and its name stands alone. */
  tabHidden: boolean
  actions: TabBarItemActions
}): React.JSX.Element {
  const { members, closed } = label
  const renaming = useBundleStore((s) => isRenaming(s, bundle.id, 'strip'))
  const speaksIn = useSpeakingInStrip()
  const speaks =
    closed && members.some((member) => (tabHidden || member !== item) && speaksIn(member.id))
  const joins = useBundleDrop((s) => s.onLabel && s.joins === bundle.id)
  const dragData: BundleDragData = { kind: 'bundle', bundleId: bundle.id, groupId }
  const drag = useDraggable({
    id: `bundle-drag:${bundle.id}`,
    data: dragData,
    disabled: renaming
  })
  const dropData: BundleLabelDropData = {
    kind: 'tab',
    worktreeId,
    groupId,
    unifiedTabId: members[0].unifiedTabId,
    visibleTabId: item.id,
    tabType: item.type,
    label: bundle.name,
    bundleLabel: {
      bundle,
      closed,
      alone: tabHidden,
      first: members[0].unifiedTabId,
      last: (members.at(-1) ?? members[0]).unifiedTabId
    }
  }
  const drop = useDroppable({
    id: `bundle-label:${bundle.id}`,
    data: dropData
  })
  const chip = (
    <span
      ref={drop.setNodeRef}
      data-bundle-label={bundle.id}
      data-bundle-closed={closed ? '' : undefined}
      data-bundle-joins={joins ? '' : undefined}
      data-bundle-line={line ?? undefined}
      style={{
        ...colorVar(bundle.color),
        ...(drag.transform
          ? { transform: `translateX(${drag.transform.x}px)`, zIndex: 30 }
          : undefined)
      }}
    >
      {renaming ? (
        <BundleNameInput bundle={bundle} worktreeId={worktreeId} />
      ) : (
        <button
          ref={drag.setNodeRef}
          type="button"
          aria-expanded={!closed}
          aria-label={`${bundle.name}, ${members.length} sekme`}
          onClick={() => toggleBundle(bundle.id, 'closed')}
          onPointerDown={(event) => drag.listeners?.onPointerDown?.(event)}
        >
          <span className="truncate">{bundle.name}</span>
          {closed ? <span className="tabular-nums opacity-75">{members.length}</span> : null}
          {speaks ? <SpeakingMark className="text-inherit" /> : null}
        </button>
      )}
    </span>
  )
  return (
    <BundleMenu
      bundle={bundle}
      worktreeId={worktreeId}
      groupId={groupId}
      at="strip"
      onCloseTabs={() => members.forEach((member) => closeTab(member, actions))}
    >
      {chip}
    </BundleMenu>
  )
}

export function BundledRow({
  role,
  item,
  worktreeId,
  groupId,
  indicator,
  actions,
  renderTab
}: {
  role: BundleRole
  item: TabBarItem
  worktreeId: string
  groupId: string
  indicator: DropIndicator
  actions: TabBarItemActions
  renderTab: (indicator: DropIndicator) => React.ReactNode
}): React.JSX.Element {
  // Another worktree's tabs in the project's strip keep their own group.
  const owner = projectStripOwner(item)
  const inside = useBundleDrop((s) => s.joins === role.bundle.id)
  // Left of the first tab is left of the label, unless the tab is about to join.
  const onLabel = role.label && (role.tabHidden || indicator === 'left') && !inside
  return (
    <>
      {role.label ? (
        <BundleLabel
          bundle={role.bundle}
          label={role.label}
          item={item}
          worktreeId={owner?.worktreeId ?? worktreeId}
          groupId={owner?.groupId ?? groupId}
          line={onLabel ? indicator : null}
          tabHidden={role.tabHidden === true}
          actions={actions}
        />
      ) : null}
      {role.tabHidden ? null : (
        <BundleColor.Provider value={role.bundle.color}>
          {renderTab(onLabel ? null : indicator)}
        </BundleColor.Provider>
      )}
    </>
  )
}
