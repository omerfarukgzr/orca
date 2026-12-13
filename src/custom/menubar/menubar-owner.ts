// Which menu-bar icon runs: ours or Orca's own. Pure (no electron) so main's tray code and tests can read it.
import { CUSTOM_FEATURES_SETTING, isCustomFeatureEnabled } from '../features'

/** Renderer toggle writes this key next to Orca's own `showMenuBarIcon` (off while ours is on). */
export const CUSTOM_MENU_BAR_SETTING = 'customMenuBar'

/** Settings whose change can move the icon between ours and Orca's. */
export const MENU_BAR_OWNER_SETTINGS = [
  CUSTOM_MENU_BAR_SETTING,
  'showMenuBarIcon',
  CUSTOM_FEATURES_SETTING
] as const

/** Never next to Orca's own icon: if that one is switched back on, ours steps aside. */
export function isCustomMenuBarEnabled(settings: object): boolean {
  return (
    Reflect.get(settings, CUSTOM_MENU_BAR_SETTING) === true &&
    Reflect.get(settings, 'showMenuBarIcon') === false &&
    isCustomFeatureEnabled('custom-menubar', settings)
  )
}

/** Orca's own icon: as the user set it, and also whenever ours was set up but does not run
 *  ("Hepsini kapat" or its switch off), since turning ours on wrote `showMenuBarIcon: false`. */
export function isOrcaMenuBarIconShown(settings: object): boolean {
  if (Reflect.get(settings, 'showMenuBarIcon') !== false) {
    return true
  }
  return (
    Reflect.get(settings, CUSTOM_MENU_BAR_SETTING) === true && !isCustomMenuBarEnabled(settings)
  )
}

export function touchesMenuBarOwner(updates: object): boolean {
  return MENU_BAR_OWNER_SETTINGS.some((key) => key in updates)
}
