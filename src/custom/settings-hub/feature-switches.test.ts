import { describe, expect, it } from 'vitest'
import { customFeatureSwitchUpdates, isCustomFeatureOn } from './feature-switches'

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
