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
import { bundleOfTab, canBundle, moveToBundle } from './bundle-actions'
import { findTab } from './bundle-order'
import { newBundle, useBundleStore, type Bundle } from './bundle-store'

export function BundleTabMenuItems({ tabId }: { tabId: string }): React.JSX.Element | null {
  const state = useAppStore.getState()
  const tab = findTab(tabId)
  if (
    !tab ||
    !canBundle(tab) ||
    // A tab lent by another worktree is grouped where it lives.
    tab.worktreeId !== state.activeWorktreeId ||
    !isCustomFeatureEnabled('tab-bundle', state.settings)
  ) {
    return null
  }
  const own = bundleOfTab(tab)
  const beside = new Map<string, Bundle>()
  for (const other of state.unifiedTabsByWorktree[tab.worktreeId] ?? []) {
    const bundle = other.groupId === tab.groupId ? bundleOfTab(other) : undefined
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
            <ContextMenuItem key={bundle.id} onSelect={() => moveToBundle(tabId, bundle)}>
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
            onSelect={() => {
              const bundle = newBundle(own ? [own, ...beside.values()] : beside.values())
              moveToBundle(tabId, bundle)
              useBundleStore.setState({ renaming: bundle.id })
            }}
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
