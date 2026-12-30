// "Gruba ekle" and "Gruptan çıkar": the tab strip's context menu hook and the sidebar row's menu hook.
import React, { createContext, useContext } from 'react'
import { FolderMinus, FolderPlus, Plus } from 'lucide-react'
import {
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger
} from '@/components/ui/context-menu'
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger
} from '@/components/ui/dropdown-menu'
import { useAppStore } from '@/store/index'
import { isCustomFeatureEnabled } from '../features'
import { bundleOfTab, canBundle, moveToBundle } from './bundle-actions'
import { findTab } from './bundle-order'
import {
  newBundle,
  sidebarSurface,
  useBundleStore,
  type Bundle,
  type BundleSurface
} from './bundle-store'

// Each surface draws its rows in the menu kind Orca opens there.
const KITS = {
  strip: {
    Item: ContextMenuItem,
    Separator: ContextMenuSeparator,
    Sub: ContextMenuSub,
    SubContent: ContextMenuSubContent,
    SubTrigger: ContextMenuSubTrigger
  },
  sidebar: {
    Item: DropdownMenuItem,
    Separator: DropdownMenuSeparator,
    Sub: DropdownMenuSub,
    SubContent: DropdownMenuSubContent,
    SubTrigger: DropdownMenuSubTrigger
  }
}

/** The tab of the sidebar row a menu opens from. */
export const RowTabId = createContext<string | null>(null)

/** Sidebar menu hook: draws nothing in a menu that is not a row's. */
export function RowBundleMenuItems(): React.JSX.Element | null {
  const tabId = useContext(RowTabId)
  const tab = tabId ? findTab(tabId) : undefined
  return tab ? <BundleTabMenuItems tabId={tab.id} at={sidebarSurface(tab)} /> : null
}

export function BundleTabMenuItems({
  tabId,
  at = 'strip'
}: {
  tabId: string
  at?: BundleSurface
}): React.JSX.Element | null {
  const state = useAppStore.getState()
  const tab = findTab(tabId)
  if (!tab || !canBundle(tab) || !isCustomFeatureEnabled('tab-bundle', state.settings)) {
    return null
  }
  const { Item, Separator, Sub, SubContent, SubTrigger } =
    KITS[at === 'strip' ? 'strip' : 'sidebar']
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
      <Sub>
        <SubTrigger className="[&>svg:last-child]:size-3.5">
          <FolderPlus className="size-3.5 shrink-0" />
          Gruba ekle
        </SubTrigger>
        <SubContent animation="none" className="whitespace-nowrap">
          {[...beside.values()].map((bundle) => (
            <Item key={bundle.id} onSelect={() => moveToBundle(tabId, bundle)}>
              <span
                aria-hidden
                className="size-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: bundle.color }}
              />
              {bundle.name}
            </Item>
          ))}
          {beside.size > 0 ? <Separator /> : null}
          <Item
            onSelect={() => {
              const bundle = newBundle(own ? [own, ...beside.values()] : beside.values())
              moveToBundle(tabId, bundle)
              useBundleStore.setState({ renaming: { id: bundle.id, at } })
            }}
          >
            <Plus className="size-3.5" />
            Yeni grup
          </Item>
        </SubContent>
      </Sub>
      {own ? (
        <Item onSelect={() => moveToBundle(tabId, null)}>
          <FolderMinus className="size-3.5" />
          Gruptan çıkar
        </Item>
      ) : null}
      {at !== 'strip' ? <Separator /> : null}
    </>
  )
}
