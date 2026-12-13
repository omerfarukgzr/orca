// The Kişisel switch is the only switch of each feature: what it shows and what one flip writes.
import {
  CUSTOM_FEATURES_SETTING,
  isCustomFeatureEnabled,
  isCustomSafeMode,
  readCustomFeatureState,
  nextCustomFeatureState,
  type CustomFeatureId
} from '../features'
import {
  isProjectViewEnabled,
  projectViewLinkUpdates,
  projectViewToggleUpdates,
  PROJECT_VIEW_SETTING
} from '../project-view/project-view-model'

type Settings = object

const MENU_BAR_SETTING = 'customMenuBar'

/** The settings as they read with "Hepsini kapat" off: what each switch itself is set to. */
export function withoutSafeMode(settings: Settings): Settings {
  const state = readCustomFeatureState(settings)
  return state.allOff
    ? { ...settings, [CUSTOM_FEATURES_SETTING]: { ...state, allOff: false } }
    : settings
}

/** "Hepsini kapat" on or off; every switch keeps its own value underneath. Orca's own link setting
 *  follows the project view: the user's choice while safe mode is on, Orca's browser again after. */
export function safeModeUpdates(on: boolean, settings: Settings): Record<string, unknown> {
  const updates: Record<string, unknown> = {
    [CUSTOM_FEATURES_SETTING]: nextCustomFeatureState(settings, { allOff: on })
  }
  if (on !== isCustomSafeMode(settings) && isProjectViewEnabled(withoutSafeMode(settings))) {
    Object.assign(updates, projectViewLinkUpdates(settings, !on))
  }
  return updates
}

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

/** Settings to write for one flip; off leaves Orca's own setting as upstream ships it.
 *  A flip during "Hepsini kapat" keeps safe mode on and takes effect when it ends. */
export function customFeatureSwitchUpdates(
  id: CustomFeatureId,
  on: boolean,
  settings: Settings
): Record<string, unknown> {
  const own = withoutSafeMode(settings)
  const updates: Record<string, unknown> = {
    [CUSTOM_FEATURES_SETTING]: nextCustomFeatureState(settings, { enabled: { id, value: on } })
  }
  if (id === 'project-view' && on !== isProjectViewEnabled(own)) {
    // In safe mode the link setting already holds the user's choice; safeModeUpdates moves it at the end.
    Object.assign(
      updates,
      isCustomSafeMode(settings) ? { [PROJECT_VIEW_SETTING]: on } : projectViewToggleUpdates(own)
    )
  }
  if (id === 'custom-menubar') {
    // Our tray replaces Orca's icon; off gives Orca's icon back.
    Object.assign(updates, { [MENU_BAR_SETTING]: on, showMenuBarIcon: !on })
  }
  return updates
}
