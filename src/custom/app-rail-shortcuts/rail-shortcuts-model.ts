// Settings sections pinned to the app rail: which ones, and where each opens.
import { CUSTOM_SETTINGS_SECTION_ID } from '../settings-hub/custom-settings-nav'

export const RAIL_SHORTCUTS_SETTING = 'customRailSettingsShortcuts'
const DEFAULT_SHORTCUTS: readonly string[] = [CUSTOM_SETTINGS_SECTION_ID]

/** Pinned section ids in pin order; never set means Kişisel alone. */
export function readRailShortcuts(settings: object | null | undefined): string[] {
  const raw = settings == null ? undefined : Reflect.get(settings, RAIL_SHORTCUTS_SETTING)
  if (!Array.isArray(raw)) {
    return [...DEFAULT_SHORTCUTS]
  }
  return [...new Set(raw.filter((id): id is string => typeof id === 'string'))]
}

/** The list after pinning (appended) or unpinning one section. */
export function nextRailShortcuts(
  current: readonly string[],
  id: string,
  pinned: boolean
): string[] {
  const rest = current.filter((entry) => entry !== id)
  return pinned ? [...rest, id] : rest
}
