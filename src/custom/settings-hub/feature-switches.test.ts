import { describe, expect, it } from 'vitest'
import {
  CUSTOM_FEATURE_GROUPS,
  CUSTOM_FEATURES,
  type CustomFeature,
  isCustomFeatureEnabled,
  isCustomSafeMode,
  isOwnSwitchOn,
  readCustomFeatureState
} from '../features'
import { applyFeatureRootClasses, featureRootClass } from '../feature-root-classes'
import {
  customFeatureSwitchUpdates,
  isCustomFeatureOn,
  safeModeUpdates,
  withoutSafeMode
} from './feature-switches'

// Saved before the switches moved to Kişisel: feature flag plus the old second switch.
const saved = {
  customFeatures: { enabled: { 'project-view': true } },
  customProjectView: true,
  customMenuBar: true,
  showMenuBarIcon: false,
  openLinksInApp: true,
  customProjectViewSavedOpenLinksInApp: false
}

describe('Kişisel switches', () => {
  it('keeps features that ran before the move on, and an old second switch left off reads as off', () => {
    expect(isCustomFeatureOn('project-view', saved)).toBe(true)
    expect(isCustomFeatureOn('custom-menubar', saved)).toBe(true)
    expect(isCustomFeatureOn('project-view', { ...saved, customProjectView: false })).toBe(false)
    expect(isCustomFeatureOn('custom-menubar', { ...saved, customMenuBar: undefined })).toBe(false)
  })

  it('off gives Orca its own settings back, and on again restores the feature', () => {
    for (const id of ['project-view', 'custom-menubar'] as const) {
      const off = { ...saved, ...customFeatureSwitchUpdates(id, false, saved) }
      expect(isCustomFeatureOn(id, off)).toBe(false)
      const on = { ...off, ...customFeatureSwitchUpdates(id, true, off) }
      expect(isCustomFeatureOn(id, on)).toBe(true)
    }
    const off = { ...saved, ...customFeatureSwitchUpdates('custom-menubar', false, saved) }
    expect(off.showMenuBarIcon).toBe(true)
    const pvOff = { ...saved, ...customFeatureSwitchUpdates('project-view', false, saved) }
    expect(pvOff.openLinksInApp).toBe(false)
  })
})

describe('Hepsini kapat and dependent switches', () => {
  const on = { customFeatures: { enabled: {} }, customProjectView: true }

  it('turns every feature off but the guards, and gives each switch back as it was', () => {
    const off = { ...on, ...safeModeUpdates(true, on) }
    expect(isCustomFeatureEnabled('cmd-click-plus', off)).toBe(false)
    expect(isCustomFeatureEnabled('terminal-look', off)).toBe(false)
    expect(isCustomFeatureEnabled('disable-auto-updater', off)).toBe(true)
    expect(isCustomFeatureEnabled('event-log', off)).toBe(true)
    expect(isCustomFeatureOn('cmd-click-plus', withoutSafeMode(off))).toBe(true)
    const back = { ...off, ...safeModeUpdates(false, off) }
    expect(isCustomFeatureEnabled('cmd-click-plus', back)).toBe(true)
  })

  it('keeps a switch flipped during safe mode for when it ends', () => {
    const off = { ...on, ...safeModeUpdates(true, on) }
    const flipped = { ...off, ...customFeatureSwitchUpdates('lsp', false, off) }
    expect(isCustomSafeMode(flipped)).toBe(true)
    const back = { ...flipped, ...safeModeUpdates(false, flipped) }
    expect(isCustomFeatureEnabled('lsp', back)).toBe(false)
    expect(isCustomFeatureEnabled('cmd-click-plus', back)).toBe(true)
  })

  it('runs a dependent feature only while the one it requires is on', () => {
    expect(isCustomFeatureEnabled('project-new-tab', on)).toBe(true)
    const pvOff = { customFeatures: { enabled: { 'project-view': false } } }
    expect(isCustomFeatureEnabled('project-new-tab', pvOff)).toBe(false)
    expect(isOwnSwitchOn('project-new-tab', readCustomFeatureState(pvOff))).toBe(true)
  })

  it('puts every feature under a known group, and requires only existing features', () => {
    const ids = new Set(CUSTOM_FEATURES.map((feature) => feature.id))
    for (const feature of CUSTOM_FEATURES as readonly CustomFeature[]) {
      expect(CUSTOM_FEATURE_GROUPS).toContain(feature.group)
      if (feature.requires) {
        expect(ids.has(feature.requires as never)).toBe(true)
      }
    }
  })

  it('switches the CSS-only features with a root class', () => {
    const classes = new Set<string>()
    const root = {
      classList: {
        toggle: (name: string, value: boolean) => (value ? classes.add(name) : classes.delete(name))
      }
    } as unknown as HTMLElement
    applyFeatureRootClasses({}, root)
    expect(classes.has(featureRootClass('terminal-look'))).toBe(true)
    applyFeatureRootClasses({ customFeatures: { allOff: true } }, root)
    expect(classes.size).toBe(0)
  })
})
