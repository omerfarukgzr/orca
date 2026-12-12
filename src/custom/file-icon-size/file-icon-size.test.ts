import { describe, expect, it } from 'vitest'
import { CUSTOM_FEATURES_SETTING } from '../features'
import { applyFileIconSize, FILE_ICON_SIZE_ROOT_CLASS } from './file-icon-size'

const root = (): HTMLElement => {
  const classes = new Set<string>()
  const props = new Map<string, string>()
  return {
    classList: {
      toggle: (name: string, on: boolean) => (on ? classes.add(name) : classes.delete(name), on),
      contains: (name: string) => classes.has(name)
    },
    style: {
      setProperty: (name: string, value: string) => props.set(name, value),
      removeProperty: (name: string) => props.delete(name),
      getPropertyValue: (name: string) => props.get(name) ?? ''
    }
  } as unknown as HTMLElement
}

const size = (el: HTMLElement): string => el.style.getPropertyValue('--custom-file-icon-size')

describe('file-icon-size', () => {
  it('is on by default at 16px', () => {
    const el = root()
    applyFileIconSize({}, el)
    expect(el.classList.contains(FILE_ICON_SIZE_ROOT_CLASS)).toBe(true)
    expect(size(el)).toBe('16px')
  })

  it('uses the chosen size, clamped to 12–20', () => {
    const el = root()
    applyFileIconSize({ [CUSTOM_FEATURES_SETTING]: { numbers: { 'file-icon-size.px': 18 } } }, el)
    expect(size(el)).toBe('18px')
    applyFileIconSize({ [CUSTOM_FEATURES_SETTING]: { numbers: { 'file-icon-size.px': 40 } } }, el)
    expect(size(el)).toBe('20px')
  })

  it('removes the class and the size when switched off', () => {
    const el = root()
    applyFileIconSize({}, el)
    applyFileIconSize({ [CUSTOM_FEATURES_SETTING]: { enabled: { 'file-icon-size': false } } }, el)
    expect(el.classList.contains(FILE_ICON_SIZE_ROOT_CLASS)).toBe(false)
    expect(size(el)).toBe('')
  })
})
