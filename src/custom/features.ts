// Fork feature switches: reading and writing `customFeatures`. The rows live in feature-catalog.ts.

import { CUSTOM_FEATURES, type CustomFeature } from './feature-catalog'
import { setDesktopRelayPairingGate } from '../shared/remote-runtime/pairing/desktop-relay-pairing-gate'

export const CUSTOM_FEATURES_SETTING = 'customFeatures'

export {
  CUSTOM_FEATURE_GROUPS,
  CUSTOM_FEATURES,
  type CustomFeature,
  type CustomFeatureGroup,
  type CustomFeatureNumber
} from './feature-catalog'

export type CustomFeatureId = (typeof CUSTOM_FEATURES)[number]['id']

export type CustomFeatureState = {
  /** "Hepsini kapat": every feature but the keepInSafeMode ones reads as off; each switch keeps its own value. */
  allOff?: boolean
  enabled?: Partial<Record<string, boolean>>
  numbers?: Partial<Record<string, number>>
}

type SettingsLike = object | null | undefined

let settingsSource: (() => SettingsLike) | null = null

/** Main registers its store once; the renderer passes settings explicitly. */
export function setCustomSettingsSource(source: (() => SettingsLike) | null): void {
  settingsSource = source
  setDesktopRelayPairingGate(isDesktopRelayPairingOn)
}

export function readCustomFeatureState(settings: SettingsLike): CustomFeatureState {
  const raw = settings == null ? undefined : Reflect.get(settings, CUSTOM_FEATURES_SETTING)
  return raw && typeof raw === 'object' ? { ...raw } : {}
}

export function getCustomFeature(id: CustomFeatureId): CustomFeature {
  const feature: CustomFeature | undefined = CUSTOM_FEATURES.find((entry) => entry.id === id)
  if (!feature) {
    throw new Error(`Unknown custom feature: ${id}`)
  }
  return feature
}

export function isCustomFeatureEnabled(
  id: CustomFeatureId,
  settings: SettingsLike = settingsSource?.()
): boolean {
  const state = readCustomFeatureState(settings)
  const feature = getCustomFeature(id)
  if (state.allOff === true && !feature.keepInSafeMode) {
    return false
  }
  if (feature.requires && !isCustomFeatureEnabled(feature.requires as CustomFeatureId, settings)) {
    return false
  }
  return isOwnSwitchOn(id, state)
}

/** The feature's own switch, ignoring "Hepsini kapat" and the feature it requires. */
export function isOwnSwitchOn(id: CustomFeatureId, state: CustomFeatureState): boolean {
  const value = state.enabled?.[id]
  return typeof value === 'boolean' ? value : getCustomFeature(id).defaultEnabled
}

export function isCustomSafeMode(settings: SettingsLike = settingsSource?.()): boolean {
  return readCustomFeatureState(settings).allOff === true
}

/** Main without a registered store (tests, tools) keeps upstream's updater. */
export function isForkUpdaterDisabled(): boolean {
  return settingsSource !== null && isCustomFeatureEnabled('disable-auto-updater')
}

/** Main without a registered store (tests, tools) keeps upstream's test-only Relay pairing gate. */
export function isDesktopRelayPairingOn(): boolean {
  return settingsSource !== null && isCustomFeatureEnabled('desktop-relay-pairing')
}

export function getCustomFeatureNumber(
  id: CustomFeatureId,
  key: string,
  settings: SettingsLike = settingsSource?.()
): number {
  const spec = getCustomFeature(id).numbers?.find((n) => n.key === key)
  if (!spec) {
    throw new Error(`Unknown custom feature number ${id}.${key}`)
  }
  const value = readCustomFeatureState(settings).numbers?.[`${id}.${key}`]
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(spec.max, Math.max(spec.min, Math.round(value)))
    : spec.default
}

/** The whole `customFeatures` value to write after one change. */
export function nextCustomFeatureState(
  settings: SettingsLike,
  change:
    | { enabled: { id: CustomFeatureId; value: boolean } }
    | { allOff: boolean }
    | { number: { id: CustomFeatureId; key: string; value: number } }
): CustomFeatureState {
  const current = readCustomFeatureState(settings)
  if ('allOff' in change) {
    return { ...current, allOff: change.allOff }
  }
  if ('enabled' in change) {
    return {
      ...current,
      enabled: { ...current.enabled, [change.enabled.id]: change.enabled.value }
    }
  }
  const { id, key, value } = change.number
  return { ...current, numbers: { ...current.numbers, [`${id}.${key}`]: value } }
}
