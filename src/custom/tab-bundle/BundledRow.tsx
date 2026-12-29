// One strip slot of a bundle: its label before the first tab, the bundle's color under every tab.
import React, { createContext, useContext, useEffect, useRef } from 'react'
import { useDraggable, useDroppable } from '@dnd-kit/core'
import { FolderMinus, Pencil, Plus, X } from 'lucide-react'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger
} from '@/components/ui/context-menu'
import type { DropIndicator } from '@/components/tab-bar/strip/drop-indicator'
import type { TabBarItem } from '@/components/tab-bar/model/tab-bar-item-model'
import type { TabBarItemActions } from '@/components/tab-bar/model/use-tab-bar-item-actions'
import { TabColorPickerRow } from '@/components/tab-bar/terminal-tabs/TabColorPickerRow'
import { TabRenameInput } from '@/components/tab-bar/strip/TabRenameInput'
import { launchClaudeTab } from '../cmd-click-plus/tab-plus-cmd-click'
import { useBundleDrop, type BundleDragData, type BundleLabelDropData } from './bundle-drag'
import { editBundles, joinNextTab } from './bundle-actions'
import { PLAIN_COLOR, toggleBundle, useBundleStore, type Bundle } from './bundle-store'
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

type ColorVar = React.CSSProperties & { '--bundle-color': string }
const colorVar = (color: string): ColorVar => ({ '--bundle-color': color })

function closeTab(item: TabBarItem, actions: TabBarItemActions): void {
  if (item.type === 'browser') {
    actions.closeBrowserTab(item.id)
  } else if (item.type === 'editor') {
    actions.closeFile(item.id)
  } else {
    actions.close(item.id)
  }
}

function NameInput({
  bundle,
  worktreeId
}: {
  bundle: Bundle
  worktreeId: string
}): React.JSX.Element {
  const ref = useRef<HTMLInputElement | null>(null)
  const kept = useRef(false)
  useEffect(() => {
    // Why a frame later: the menu that opened this gives focus back as it closes.
    const frame = requestAnimationFrame(() => ref.current?.select())
    return () => cancelAnimationFrame(frame)
  }, [])
  const finish = (name: string | null): void => {
    if (kept.current) {
      return
    }
    kept.current = true
    if (name?.trim()) {
      editBundles(worktreeId, { do: 'change', bundle: bundle.id, name: name.trim() })
    }
    useBundleStore.setState({ renaming: null })
  }
  return (
    <span className="flex w-24" onPointerDown={(event) => event.stopPropagation()}>
      <TabRenameInput
        ref={ref}
        defaultValue={bundle.name}
        aria-label="Grup adı"
        onBlur={(event) => finish(event.currentTarget.value)}
        onKeyDown={(event) => {
          event.stopPropagation()
          if (event.key === 'Enter') {
            finish(event.currentTarget.value)
          } else if (event.key === 'Escape') {
            finish(null)
          }
        }}
      />
    </span>
  )
}

function BundleLabel({
  bundle,
  label,
  item,
  worktreeId,
  groupId,
  line,
  actions
}: {
  bundle: Bundle
  label: NonNullable<BundleRole['label']>
  item: TabBarItem
  worktreeId: string
  groupId: string
  line: DropIndicator
  actions: TabBarItemActions
}): React.JSX.Element {
  const { members, closed } = label
  const renaming = useBundleStore((s) => s.renaming === bundle.id)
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
        <NameInput bundle={bundle} worktreeId={worktreeId} />
      ) : (
        <button
          ref={drag.setNodeRef}
          type="button"
          aria-expanded={!closed}
          aria-label={`${bundle.name}, ${members.length} sekme`}
          onClick={() => toggleBundle(bundle.id)}
          onPointerDown={(event) => drag.listeners?.onPointerDown?.(event)}
        >
          <span className="truncate">{bundle.name}</span>
          {closed ? <span className="tabular-nums opacity-75">{members.length}</span> : null}
        </button>
      )}
    </span>
  )
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{chip}</ContextMenuTrigger>
      <ContextMenuContent animation="none" className="whitespace-nowrap">
        <ContextMenuItem onSelect={() => useBundleStore.setState({ renaming: bundle.id })}>
          <Pencil className="size-3.5" />
          Adı değiştir
        </ContextMenuItem>
        <TabColorPickerRow
          selectedColor={bundle.color}
          onSelectColor={(color) =>
            editBundles(worktreeId, {
              do: 'change',
              bundle: bundle.id,
              color: color ?? PLAIN_COLOR
            })
          }
        />
        <ContextMenuSeparator />
        <ContextMenuItem
          onSelect={() => {
            joinNextTab(worktreeId, groupId, bundle)
            launchClaudeTab(worktreeId, groupId)
          }}
        >
          <Plus className="size-3.5" />
          Grupta yeni Claude sekmesi
        </ContextMenuItem>
        <ContextMenuItem
          onSelect={() => editBundles(worktreeId, { do: 'dissolve', bundle: bundle.id })}
        >
          <FolderMinus className="size-3.5" />
          Grubu çöz, sekmeler kalsın
        </ContextMenuItem>
        <ContextMenuItem onSelect={() => members.forEach((member) => closeTab(member, actions))}>
          <X className="size-3.5" />
          Gruptaki sekmeleri kapat
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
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
          worktreeId={worktreeId}
          groupId={groupId}
          line={onLabel ? indicator : null}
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
