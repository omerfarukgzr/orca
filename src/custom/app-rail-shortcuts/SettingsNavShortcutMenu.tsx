import React from 'react'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger
} from '@/components/ui/context-menu'
import { isSettingsNavigationTarget } from '@/components/settings/navigation/settings-navigation-types'
import { useAppStore } from '@/store/index'
import { isCustomFeatureEnabled } from '../features'
import { readRailShortcuts } from './rail-shortcuts-model'
import { setSettingsShortcutPinned } from './use-app-rail-settings-shortcuts'

/** Settings list row's right-click: pin the section to the app rail or unpin it. */
export function SettingsNavShortcutMenu({
  sectionId,
  children
}: {
  sectionId: string
  children: React.ReactElement
}): React.JSX.Element {
  const settings = useAppStore((s) => s.settings)
  const pinnable =
    isCustomFeatureEnabled('app-rail-shortcuts', settings) &&
    isSettingsNavigationTarget({ pane: sectionId, repoId: null })
  if (!pinnable) {
    return children
  }
  const pinned = readRailShortcuts(settings).includes(sectionId)
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem onSelect={() => setSettingsShortcutPinned(sectionId, !pinned)}>
          {pinned ? 'Çubuktan kaldır' : 'Çubuğa ekle'}
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  )
}
