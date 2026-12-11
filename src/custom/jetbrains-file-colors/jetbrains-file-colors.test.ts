import { describe, expect, it } from 'vitest'
import { STATUS_COLORS } from '../../renderer/src/lib/source-control/paths/git-path-decoration'
import { CUSTOM_FEATURES_SETTING } from '../features'
import {
  applyJetbrainsFileColors,
  JETBRAINS_ROOT_CLASS,
  JETBRAINS_STATUS_COLORS
} from './jetbrains-file-colors'

const root = (): Element => {
  const classes = new Set<string>()
  return {
    classList: {
      toggle: (name: string, on: boolean) => (on ? classes.add(name) : classes.delete(name), on),
      contains: (name: string) => classes.has(name)
    }
  } as unknown as Element
}

describe('jetbrains-file-colors', () => {
  it('hooks every status into STATUS_COLORS with Orca’s own color as the fallback', () => {
    expect(STATUS_COLORS).toEqual(JETBRAINS_STATUS_COLORS)
    expect(STATUS_COLORS.untracked).toBe('var(--jb-file-unknown, var(--git-decoration-untracked))')
    expect(STATUS_COLORS.modified).toBe('var(--jb-file-modified, var(--git-decoration-modified))')
  })

  it('sets the root class only while the switch is on (default on)', () => {
    const el = root()
    applyJetbrainsFileColors({}, el)
    expect(el.classList.contains(JETBRAINS_ROOT_CLASS)).toBe(true)
    applyJetbrainsFileColors(
      { [CUSTOM_FEATURES_SETTING]: { enabled: { 'jetbrains-file-colors': false } } },
      el
    )
    expect(el.classList.contains(JETBRAINS_ROOT_CLASS)).toBe(false)
    applyJetbrainsFileColors(
      { [CUSTOM_FEATURES_SETTING]: { enabled: { 'jetbrains-file-colors': true } } },
      el
    )
    expect(el.classList.contains(JETBRAINS_ROOT_CLASS)).toBe(true)
  })
})
