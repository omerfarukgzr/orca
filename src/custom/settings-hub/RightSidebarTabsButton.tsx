import React, { useEffect, useState } from 'react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { useAppStore } from '@/store/index'
import { isCustomFeatureEnabled } from '../features'
import { TabBarCreateRowCustomizer } from '@/components/tab-bar/create-menu/TabBarCreateRowCustomizer'
import type { TabBarCreateRowItem } from '@/components/tab-bar/create-menu/tab-bar-create-row-item'
import type { ActivityBarItem } from '@/components/right-sidebar/activity-bar/activity-bar-buttons'
import { reorderActivityOrders } from '@/components/right-sidebar/activity-bar/activity-bar-arrangement'
import type { KeybindingActionId } from '../../shared/keybindings/types'
import { customBuiltinTabHiding } from './feature-gates'
import {
  registerRightSidebarTabsHost,
  setRightSidebarTabsMenuOpen,
  useRightSidebarTabsMenuOpen
} from './right-sidebar-tabs-menu'

/** Next hidden list: ids outside this page keep their state, this page's follow the customizer. */
export function nextActivityBarHidden(
  stored: readonly string[],
  pageIds: readonly string[],
  hiddenIds: readonly string[]
): string[] {
  const onPage = new Set(pageIds)
  return [...stored.filter((id) => !onPage.has(id)), ...hiddenIds]
}

/** Off ("right-sidebar-tabs" in Kişisel): no customizer, so the strip's context menu keeps Orca's own rows. */
export function RightSidebarTabsButton(props: {
  items: ActivityBarItem[]
  isBotPage?: boolean
}): React.JSX.Element | null {
  const enabled = useAppStore((s) => isCustomFeatureEnabled('right-sidebar-tabs', s.settings))
  return enabled ? <RightSidebarTabsCustomizer {...props} /> : null
}

/** The + menu's customizer for the sidebar's own tabs, anchored at the strip's right edge and opened from its context menu. */
function RightSidebarTabsCustomizer({
  items,
  isBotPage = false
}: {
  items: ActivityBarItem[]
  isBotPage?: boolean
}): React.JSX.Element {
  const hidden = useAppStore((s) => s.activityBarHidden)
  const open = useRightSidebarTabsMenuOpen()
  useEffect(() => registerRightSidebarTabsHost(), [])
  const [recordingActionId, setRecordingActionId] = useState<KeybindingActionId | null>(null)
  const builtinsHideable = customBuiltinTabHiding()
  const toRow = (item: ActivityBarItem): TabBarCreateRowItem => ({
    id: item.id,
    label: item.accessibleTitle ?? item.title,
    icon: <item.icon size={14} />,
    // Built-ins hide only with the bottom panel on; a hidden one can always come back.
    locked: !item.pluginKey && !builtinsHideable && !hidden.includes(item.id),
    run: () => {}
  })
  const visible = items.filter((item) => !hidden.includes(item.id)).map(toRow)
  const hiddenRows = items.filter((item) => hidden.includes(item.id)).map(toRow)

  const arrange = (visibleIds: string[], hiddenIds: string[]): void => {
    if (visibleIds.length === 0) {
      return
    }
    const state = useAppStore.getState()
    const orders = { order: state.activityBarOrder, botOrder: state.activityBarBotOrder }
    const next = reorderActivityOrders(orders, isBotPage, [...visibleIds, ...hiddenIds])
    if (isBotPage) {
      state.setActivityBarBotOrder(next.botOrder)
    } else {
      state.setActivityBarOrder(next.order)
    }
    state.setActivityBarHidden(
      nextActivityBarHidden(
        state.activityBarHidden,
        items.map((item) => item.id),
        hiddenIds
      )
    )
    const active = state.rightSidebarEffectiveTab
    if (active && hiddenIds.includes(active)) {
      state.setRightSidebarTab(visibleIds[0] as ActivityBarItem['id'])
    }
  }

  return (
    <DropdownMenu modal={false} open={open} onOpenChange={setRightSidebarTabsMenuOpen}>
      <DropdownMenuTrigger asChild>
        <span aria-hidden className="size-0" data-right-sidebar-tabs-button="" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        collisionPadding={8}
        className="w-[19rem]"
        data-right-sidebar-tabs-menu=""
      >
        <TabBarCreateRowCustomizer
          shownLabel="Sağ panelde"
          visible={visible}
          hidden={hiddenRows}
          recordingActionId={recordingActionId}
          onRecordingChange={setRecordingActionId}
          onArrange={arrange}
          onReset={() => {
            const state = useAppStore.getState()
            state.setActivityBarOrder([])
            state.setActivityBarBotOrder([])
            state.setActivityBarHidden([])
          }}
          onOpenShortcutSettings={() => {
            const store = useAppStore.getState()
            store.openSettingsTarget({ pane: 'shortcuts', repoId: null })
            store.openSettingsPage()
          }}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
