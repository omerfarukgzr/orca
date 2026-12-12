import React, { useState } from 'react'
import { Settings } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useAppStore } from '@/store/index'
import { TabBarCreateRowCustomizer } from '@/components/tab-bar/create-menu/TabBarCreateRowCustomizer'
import type { TabBarCreateRowItem } from '@/components/tab-bar/create-menu/tab-bar-create-row-item'
import type { ActivityBarItem } from '@/components/right-sidebar/activity-bar/activity-bar-buttons'
import { reorderActivityOrders } from '@/components/right-sidebar/activity-bar/activity-bar-arrangement'
import type { KeybindingActionId } from '../../shared/keybindings/types'
import { customBuiltinTabHiding } from './feature-gates'

/** Next hidden list: ids outside this page keep their state, this page's follow the customizer. */
export function nextActivityBarHidden(
  stored: readonly string[],
  pageIds: readonly string[],
  hiddenIds: readonly string[]
): string[] {
  const onPage = new Set(pageIds)
  return [...stored.filter((id) => !onPage.has(id)), ...hiddenIds]
}

/** Gear beside the right sidebar's tabs: the + menu's customizer, for the sidebar's own tabs. */
export function RightSidebarTabsButton({
  items,
  isBotPage = false
}: {
  items: ActivityBarItem[]
  isBotPage?: boolean
}): React.JSX.Element {
  const hidden = useAppStore((s) => s.activityBarHidden)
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
    <DropdownMenu modal={false}>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="sidebar-toggle"
              aria-label="Sağ panel sekmeleri"
              data-right-sidebar-tabs-button=""
            >
              <Settings className="size-3.5" />
            </button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent side="bottom" sideOffset={6}>
          Sağ panel sekmeleri
        </TooltipContent>
      </Tooltip>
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
