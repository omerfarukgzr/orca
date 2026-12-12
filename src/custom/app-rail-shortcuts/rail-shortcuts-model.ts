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

export const RAIL_ORDER_SETTING = 'customRailOrder'
export const SHORTCUT_KEY_PREFIX = 'settings:'

/** Saved top-group order as rail keys (Orca page ids, `settings:<section>` for shortcuts). */
export function readRailOrder(settings: object | null | undefined): string[] {
  const raw = settings == null ? undefined : Reflect.get(settings, RAIL_ORDER_SETTING)
  return Array.isArray(raw) ? raw.filter((key): key is string => typeof key === 'string') : []
}

/** Keys in saved order; ones never placed keep their given order at the end, so a new pin lands last. */
export function orderRailKeys(keys: readonly string[], saved: readonly string[]): string[] {
  const rank = new Map(saved.map((key, index) => [key, index]))
  const placed = keys.filter((key) => rank.has(key))
  placed.sort((a, b) => (rank.get(a) ?? 0) - (rank.get(b) ?? 0))
  return [...placed, ...keys.filter((key) => !rank.has(key))]
}

/** The order to save after dragging `from` onto `to`: shown keys as dropped, hidden saved keys kept after them. */
export function movedRailOrder(
  shown: readonly string[],
  saved: readonly string[],
  from: string,
  to: string
): string[] {
  const next = shown.filter((key) => key !== from)
  const target = shown.indexOf(to)
  if (target === -1 || !shown.includes(from)) {
    return [...shown, ...saved.filter((key) => !shown.includes(key))]
  }
  next.splice(target, 0, from)
  return [...next, ...saved.filter((key) => !shown.includes(key))]
}
