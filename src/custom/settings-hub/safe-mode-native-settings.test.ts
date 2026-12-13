import { describe, expect, it } from 'vitest'
import { isCustomMenuBarEnabled, isOrcaMenuBarIconShown } from '../menubar/menubar-owner'
import { isProjectViewEnabled } from '../project-view/project-view-model'
import { customFeatureSwitchUpdates, safeModeUpdates } from './feature-switches'

// Both of our features running: they wrote Orca's own icon off and its links into Orca.
const running = {
  customFeatures: { enabled: {} },
  customProjectView: true,
  customMenuBar: true,
  showMenuBarIcon: false,
  openLinksInApp: true,
  customProjectViewSavedOpenLinksInApp: false
}

describe('Hepsini kapat gives Orca its own menu-bar icon back', () => {
  it('shows Orca icon only while ours does not run', () => {
    expect(isCustomMenuBarEnabled(running)).toBe(true)
    expect(isOrcaMenuBarIconShown(running)).toBe(false)
    const safe = { ...running, ...safeModeUpdates(true, running) }
    expect(isCustomMenuBarEnabled(safe)).toBe(false)
    expect(isOrcaMenuBarIconShown(safe)).toBe(true)
    const back = { ...safe, ...safeModeUpdates(false, safe) }
    expect(isOrcaMenuBarIconShown(back)).toBe(false)
  })

  it('shows Orca icon when our switch is off, and keeps the user choice when both are off', () => {
    const off = { ...running, customFeatures: { enabled: { 'custom-menubar': false } } }
    expect(isOrcaMenuBarIconShown(off)).toBe(true)
    expect(isOrcaMenuBarIconShown({ customMenuBar: false, showMenuBarIcon: false })).toBe(false)
    expect(isOrcaMenuBarIconShown({})).toBe(true)
  })
})

describe('Hepsini kapat gives links back to the user choice', () => {
  it('restores openLinksInApp in safe mode and sends links to Orca again after', () => {
    const safe = { ...running, ...safeModeUpdates(true, running) }
    expect(safe.openLinksInApp).toBe(false)
    expect(isProjectViewEnabled(safe)).toBe(false)
    // A choice made during safe mode is the one kept for the next time the view turns off.
    const chosen = { ...safe, openLinksInApp: true }
    const back = { ...chosen, ...safeModeUpdates(false, chosen) }
    expect(back.openLinksInApp).toBe(true)
    expect(back.customProjectViewSavedOpenLinksInApp).toBe(true)
    expect(isProjectViewEnabled(back)).toBe(true)
  })

  it('does not move links twice or when the project view is off', () => {
    const safe = { ...running, ...safeModeUpdates(true, running) }
    expect(safeModeUpdates(true, safe)).not.toHaveProperty('openLinksInApp')
    const pvOff = { ...running, customProjectView: false, openLinksInApp: true }
    expect(safeModeUpdates(true, pvOff)).not.toHaveProperty('openLinksInApp')
  })

  it('a project-view flip during safe mode leaves the link setting to safe mode', () => {
    const safe = { ...running, ...safeModeUpdates(true, running) }
    const off = { ...safe, ...customFeatureSwitchUpdates('project-view', false, safe) }
    expect(off.openLinksInApp).toBe(false)
    const back = { ...off, ...safeModeUpdates(false, off) }
    expect(back.openLinksInApp).toBe(false)
    const on = { ...back, ...customFeatureSwitchUpdates('project-view', true, back) }
    expect(on.openLinksInApp).toBe(true)
  })
})
