// Tab context menu hook: "Gruba ekle" and "Gruptan çıkar", the same on every kind of tab.
import React from 'react'
import { FolderMinus, FolderPlus, Plus } from 'lucide-react'
import {
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger
} from '@/components/ui/context-menu'
import { useAppStore } from '@/store/index'
import { isCustomFeatureEnabled } from '../features'
import { isPairedRow } from '../host-menu/row-facts'
import { findTab, moveToBundle } from './bundle-order'
import { bundleOf, startBundle, useSavedBundles, type Bundle } from './bundle-store'

export function BundleTabMenuItems({ tabId }: { tabId: string }): React.JSX.Element | null {
  const saved = useSavedBundles()
  const state = useAppStore.getState()
  const tab = findTab(tabId)
  if (
    !tab ||
    tab.isPinned ||
    // A tab lent by another worktree, and a paired Mac's, are grouped where they live.
    tab.worktreeId !== state.activeWorktreeId ||
    isPairedRow(state, tab.worktreeId, tab) ||
    !isCustomFeatureEnabled('tab-bundle', state.settings)
  ) {
    return null
  }
  const own = bundleOf(saved, tab.entityId)
  const beside = new Map<string, Bundle>()
  for (const other of state.unifiedTabsByWorktree[tab.worktreeId] ?? []) {
    const bundle =
      other.groupId === tab.groupId && !other.isPinned ? bundleOf(saved, other.entityId) : undefined
    if (bundle && bundle.id !== own?.id) {
      beside.set(bundle.id, bundle)
    }
  }
  return (
    <>
      <ContextMenuSub>
        <ContextMenuSubTrigger className="[&>svg:last-child]:size-3.5">
          <FolderPlus className="size-3.5 shrink-0" />
          Gruba ekle
        </ContextMenuSubTrigger>
        <ContextMenuSubContent animation="none" className="whitespace-nowrap">
          {[...beside.values()].map((bundle) => (
            <ContextMenuItem key={bundle.id} onSelect={() => moveToBundle(tabId, bundle.id)}>
              <span
                aria-hidden
                className="size-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: bundle.color }}
              />
              {bundle.name}
            </ContextMenuItem>
          ))}
          {beside.size > 0 ? <ContextMenuSeparator /> : null}
          <ContextMenuItem
            onSelect={() => moveToBundle(tabId, startBundle(tab.entityId, beside.values()))}
          >
            <Plus className="size-3.5" />
            Yeni grup
          </ContextMenuItem>
        </ContextMenuSubContent>
      </ContextMenuSub>
      {own ? (
        <ContextMenuItem onSelect={() => moveToBundle(tabId, null)}>
          <FolderMinus className="size-3.5" />
          Gruptan çıkar
        </ContextMenuItem>
      ) : null}
    </>
  )
}
