import type { GlobalSettings } from '../../../shared/settings/global-settings-types'
import {
  NEW_TAB_MENU_LAYOUT_SETTING,
  normalizeNewTabMenuLayout
} from '../../../shared/new-tab-menu/new-tab-menu-layout'
import { validateDesktopSettingsUpdate } from '#shared/desktop-settings/desktop-settings-update-schema'
import { isActualPlainObject } from '#shared/validation/settings-object-guards' // CUSTOM-HOOK: settings-hub
import { splitForkSettings } from '../../../custom/fork-setting-keys' // CUSTOM-HOOK: settings-hub

export function sanitizeRendererSettingsUpdate(
  args: Partial<GlobalSettings>,
  currentSettings?: Partial<GlobalSettings>
): Partial<GlobalSettings> {
  // CUSTOM-HOOK: settings-hub (Orca refuses keys it does not know); a non-object still goes to its check
  const split = isActualPlainObject(args) ? splitForkSettings(args) : { fork: {}, orca: args }
  const sanitizedArgs = {
    ...validateDesktopSettingsUpdate(split.orca, currentSettings),
    ...split.fork
  }
  for (const key of Object.values(NEW_TAB_MENU_LAYOUT_SETTING)) {
    if (Object.hasOwn(sanitizedArgs, key)) {
      sanitizedArgs[key] = normalizeNewTabMenuLayout(sanitizedArgs[key])
    }
  }
  return sanitizedArgs
}
