import React from 'react'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger
} from '@/components/ui/context-menu'
import type { SettingsNavSection } from '@/components/settings/navigation/settings-navigation-types'
import {
  APP_RAIL_ICON_SIZE,
  APP_RAIL_ICON_STROKE_WIDTH,
  AppRailButton,
  RailItem,
  type AppRailItemId
} from '@/components/app-rail/AppRailButton'

// Rail roving focus finds buttons by this attribute; the id is ours, not one of Orca's rail pages.
const SHORTCUT_ITEM_ID: string = 'settings-shortcut'

/** A pinned Settings section on the rail, drawn with Orca's rail button and the section's own icon. */
export function SettingsShortcutButton({
  section,
  onOpen,
  onRemove
}: {
  section: SettingsNavSection
  onOpen: () => void
  onRemove: () => void
}): React.JSX.Element {
  const Icon = section.icon
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div className="flex">
          <RailItem tooltip={section.title}>
            <AppRailButton
              itemId={SHORTCUT_ITEM_ID as AppRailItemId}
              data-settings-shortcut={section.id}
              icon={
                <Icon
                  size={APP_RAIL_ICON_SIZE}
                  strokeWidth={APP_RAIL_ICON_STROKE_WIDTH}
                  aria-hidden
                />
              }
              label={section.title}
              tabStop={false}
              onClick={onOpen}
            />
          </RailItem>
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem onSelect={onOpen}>Aç</ContextMenuItem>
        <ContextMenuItem onSelect={onRemove}>Kısayolu kaldır</ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  )
}
