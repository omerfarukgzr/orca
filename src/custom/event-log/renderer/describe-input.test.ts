import { describe, expect, it } from 'vitest'
import { focusRegionOf } from './describe-input'

/** An element inside the given ancestors; `closest` matches any listed selector part. */
function elementInside(...ancestors: string[]): EventTarget {
  const target = {
    closest: (selector: string) =>
      selector.split(',').some((part) => ancestors.includes(part.trim())) ? target : null
  }
  return target as unknown as EventTarget
}

describe('focusRegionOf', () => {
  it('names a sidebar row click sidebar, not menu', () => {
    expect(focusRegionOf(elementInside('[data-sidebar-content-shell]', '[role="treeitem"]'))).toBe(
      'sidebar'
    )
    expect(focusRegionOf(elementInside('[data-sidebar-content-shell]', '[role="listbox"]'))).toBe(
      'sidebar'
    )
  })

  it('still names a portalled menu menu', () => {
    expect(focusRegionOf(elementInside('[role="menu"]'))).toBe('menu')
  })
})
