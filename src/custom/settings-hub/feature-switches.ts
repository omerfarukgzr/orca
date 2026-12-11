// The Kişisel switch is the only switch of each feature: what it shows and what one flip writes.
import {
  CUSTOM_FEATURES_SETTING,
  isCustomFeatureEnabled,
  nextCustomFeatureState,
  type CustomFeatureId
} from '../features'
import { isProjectViewEnabled, projectViewToggleUpdates } from '../project-view/project-view-model'

type Settings = object

const MENU_BAR_SETTING = 'customMenuBar'

/** On only when the feature actually runs, so an old second switch left off reads as off. */
export function isCustomFeatureOn(id: CustomFeatureId, settings: Settings): boolean {
  if (id === 'project-view') {
    return isProjectViewEnabled(settings)
  }
  if (id === 'custom-menubar') {
    return (
      Reflect.get(settings, MENU_BAR_SETTING) === true &&
      Reflect.get(settings, 'showMenuBarIcon') === false &&
      isCustomFeatureEnabled(id, settings)
    )
  }
  return isCustomFeatureEnabled(id, settings)
}

/** Settings to write for one flip; off leaves Orca's own setting as upstream ships it. */
export function customFeatureSwitchUpdates(
  id: CustomFeatureId,
  on: boolean,
  settings: Settings
): Record<string, unknown> {
  const updates: Record<string, unknown> = {
    [CUSTOM_FEATURES_SETTING]: nextCustomFeatureState(settings, { enabled: { id, value: on } })
  }
  if (id === 'project-view' && on !== isProjectViewEnabled(settings)) {
    Object.assign(updates, projectViewToggleUpdates(settings))
  }
  if (id === 'custom-menubar') {
    // Our tray replaces Orca's icon; off gives Orca's icon back.
    Object.assign(updates, { [MENU_BAR_SETTING]: on, showMenuBarIcon: !on })
  }
  return updates
}
