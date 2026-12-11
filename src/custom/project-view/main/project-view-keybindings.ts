import type { GlobalSettings } from '../../../shared/settings/global-settings-types'
import type { KeybindingActionId } from '../../../shared/keybindings/types'
import { getUnavailableKeybindingActionIds } from '../../../shared/keybindings/keybinding-feature-gates'
import { isProjectViewEnabled } from '../project-view-model'

/** ⌥Tab belongs to the project view; a saved "previous recent tab" chord would swap the tab back. */
export function projectViewUnavailableActions(
  settings: GlobalSettings
): readonly KeybindingActionId[] {
  const unavailable = getUnavailableKeybindingActionIds(settings)
  return isProjectViewEnabled(settings) ? [...unavailable, 'tab.previousRecent'] : unavailable
}
