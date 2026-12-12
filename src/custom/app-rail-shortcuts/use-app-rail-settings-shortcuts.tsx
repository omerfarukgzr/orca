import React, { useCallback } from 'react'
import { useAppStore } from '@/store/index'
import type { GlobalSettings } from '../../shared/settings/global-settings-types'
import {
  isSettingsNavigationTarget,
  type SettingsNavSection
} from '@/components/settings/navigation/settings-navigation-types'
import { useSettingsNavigationMetadata } from '@/components/settings/navigation/useSettingsNavigationMetadata'
import type { AppRailCustomizeRow } from '@/components/app-rail/AppRailCustomizeMenu'
import { APP_RAIL_ITEM_ATTRIBUTE } from '@/components/app-rail/AppRailButton'
import { isCustomFeatureEnabled } from '../features'
import {
  RAIL_SHORTCUTS_SETTING,
  nextRailShortcuts,
  readRailShortcuts
} from './rail-shortcuts-model'
import { SettingsShortcutButton } from './SettingsShortcutButton'

/** A section the rail can open directly: every Settings list entry but projects and bot pages. */
function isShortcutSection(section: SettingsNavSection): boolean {
  return (
    section.group !== 'repositories' &&
    isSettingsNavigationTarget({ pane: section.id, repoId: null })
  )
}

export function openSettingsSection(id: string): void {
  const state = useAppStore.getState()
  const target = { pane: id, repoId: null }
  if (isSettingsNavigationTarget(target)) {
    state.openSettingsTarget(target)
  }
  state.openSettingsPage()
}

function saveShortcuts(ids: string[]): void {
  void useAppStore
    .getState()
    .updateSettings({ [RAIL_SHORTCUTS_SETTING]: ids } as Partial<GlobalSettings>)
}

export type AppRailSettingsShortcuts = {
  /** Rail slots the pinned buttons take before the rail folds pages into More. */
  slots: number
  buttons: React.ReactNode
  customizeRows: AppRailCustomizeRow[]
  onRailContextMenu: (event: React.MouseEvent<HTMLElement>) => void
}

/** Kişisel › app-rail-shortcuts: pinned Settings sections on the rail, managed from the rail's Customize menu. */
export function useAppRailSettingsShortcuts(): AppRailSettingsShortcuts {
  const settings = useAppStore((s) => s.settings)
  const enabled = isCustomFeatureEnabled('app-rail-shortcuts', settings)
  const sections = useSettingsNavigationMetadata(undefined, enabled).filter(isShortcutSection)
  const pinned = enabled ? readRailShortcuts(settings) : []
  const byId = new Map(sections.map((section) => [section.id, section]))
  const shown = pinned.flatMap((id) => byId.get(id) ?? [])
  const onRailContextMenu = useCallback(
    (event: React.MouseEvent<HTMLElement>) => {
      if (!enabled || event.defaultPrevented || !(event.target instanceof Element)) {
        return
      }
      if (event.target.closest(`[${APP_RAIL_ITEM_ATTRIBUTE}]`)) {
        return
      }
      const trigger = event.currentTarget.querySelector<HTMLElement>(
        `[${APP_RAIL_ITEM_ATTRIBUTE}="customize"], [${APP_RAIL_ITEM_ATTRIBUTE}="more"]`
      )
      if (!trigger) {
        return
      }
      event.preventDefault()
      // Radix menu triggers open on a primary pointerdown, so the rail's own "…" opens as if pressed.
      trigger.dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerType: 'mouse' })
      )
    },
    [enabled]
  )
  if (!enabled) {
    return { slots: 0, buttons: null, customizeRows: [], onRailContextMenu }
  }
  const customizeRows: AppRailCustomizeRow[] = sections.map((section, index) => {
    const on = pinned.includes(section.id)
    const Icon = section.icon
    return {
      id: `settings-shortcut:${section.id}`,
      label: section.title,
      icon: <Icon className="size-3.5" aria-hidden />,
      shown: on,
      separatorBefore: index === 0,
      heading: index === 0 ? 'Ayar kısayolları' : undefined,
      onToggle: () => saveShortcuts(nextRailShortcuts(pinned, section.id, !on))
    }
  })
  const buttons = shown.map((section) => (
    <SettingsShortcutButton
      key={section.id}
      section={section}
      onOpen={() => openSettingsSection(section.id)}
      onRemove={() => saveShortcuts(nextRailShortcuts(pinned, section.id, false))}
    />
  ))
  return { slots: shown.length, buttons, customizeRows, onRailContextMenu }
}
