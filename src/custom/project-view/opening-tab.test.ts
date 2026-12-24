import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  isPassedTab,
  isPassingThrough,
  noteOpeningTab,
  OPENING_LIMIT_MS,
  whenOpeningExpires
} from './opening-tab'

const tabs = [
  { id: 'u-old', entityId: 'old' },
  { id: 'u-asked', entityId: 'asked' }
]
const screen = (activeWorktreeId: string, activeTabId: string) => ({
  activeWorktreeId,
  groupsByWorktree: { b: [{ activeTabId }] },
  unifiedTabsByWorktree: { b: tabs }
})

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.runAllTimers()
  vi.useRealTimers()
})

it('reads nothing in the project until the asked tab is front', () => {
  noteOpeningTab('b', 'asked', {})
  // The project being left is still really on screen.
  expect(isPassingThrough(screen('a', 'u-old'))).toBe(false)
  expect(isPassingThrough(screen('b', 'u-old'))).toBe(true)
  expect(isPassedTab('b', tabs[0])).toBe(true)
  expect(isPassedTab('b', tabs[1])).toBe(false)
  expect(isPassingThrough(screen('b', 'u-asked'))).toBe(false)
  // Going to the old tab afterwards is a real look.
  expect(isPassingThrough(screen('b', 'u-old'))).toBe(false)
  expect(isPassedTab('b', tabs[0])).toBe(false)
})

it('takes the tab strip’s own id as well', () => {
  noteOpeningTab('b', 'u-asked', {})
  expect(isPassingThrough(screen('b', 'u-asked'))).toBe(false)
})

it('reads the screen again when the asked tab never comes', () => {
  const rescan = vi.fn()
  const stop = whenOpeningExpires(rescan)
  noteOpeningTab('b', 'gone', {})
  expect(isPassingThrough(screen('b', 'u-old'))).toBe(true)
  vi.advanceTimersByTime(OPENING_LIMIT_MS)
  expect(rescan).toHaveBeenCalledTimes(1)
  expect(isPassingThrough(screen('b', 'u-old'))).toBe(false)
  stop()
})

it('leaves Orca as it is while the switch is off', () => {
  noteOpeningTab('b', 'asked', { customFeatures: { allOff: true } })
  expect(isPassingThrough(screen('b', 'u-old'))).toBe(false)
})
