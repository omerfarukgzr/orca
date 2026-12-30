// A bundle's name menu and name field, the same in the strip and the sidebar.
import React, { useEffect, useRef } from 'react'
import { FolderMinus, Pencil, Plus, X } from 'lucide-react'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger
} from '@/components/ui/context-menu'
import { TabColorPickerRow } from '@/components/tab-bar/terminal-tabs/TabColorPickerRow'
import { TabRenameInput } from '@/components/tab-bar/strip/TabRenameInput'
import { activateAndRevealWorktree } from '@/lib/workspace/activation/worktree-activation'
import { useAppStore } from '@/store/index'
import { launchClaudeTab } from '../cmd-click-plus/tab-plus-cmd-click'
import { editBundles, joinNextTab } from './bundle-actions'
import { PLAIN_COLOR, useBundleStore, type Bundle, type BundleSurface } from './bundle-store'

type ColorVar = React.CSSProperties & { '--bundle-color': string }
export const colorVar = (color: string): ColorVar => ({ '--bundle-color': color })

export function BundleNameInput({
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

function openClaudeIn(bundle: Bundle, worktreeId: string, groupId: string): void {
  if (useAppStore.getState().activeWorktreeId !== worktreeId) {
    activateAndRevealWorktree(worktreeId)
  }
  joinNextTab(worktreeId, groupId, bundle)
  launchClaudeTab(worktreeId, groupId)
}

export function BundleMenu({
  bundle,
  worktreeId,
  groupId,
  at,
  onCloseTabs,
  children
}: {
  bundle: Bundle
  worktreeId: string
  groupId: string
  at: BundleSurface
  onCloseTabs: () => void
  children: React.JSX.Element
}): React.JSX.Element {
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
      <ContextMenuContent animation="none" className="whitespace-nowrap">
        <ContextMenuItem
          onSelect={() => useBundleStore.setState({ renaming: { id: bundle.id, at } })}
        >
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
        <ContextMenuItem onSelect={() => openClaudeIn(bundle, worktreeId, groupId)}>
          <Plus className="size-3.5" />
          Grupta yeni Claude sekmesi
        </ContextMenuItem>
        <ContextMenuItem
          onSelect={() => editBundles(worktreeId, { do: 'dissolve', bundle: bundle.id })}
        >
          <FolderMinus className="size-3.5" />
          Grubu çöz, sekmeler kalsın
        </ContextMenuItem>
        <ContextMenuItem onSelect={onCloseTabs}>
          <X className="size-3.5" />
          Gruptaki sekmeleri kapat
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  )
}
