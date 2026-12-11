import { describe, expect, it } from 'vitest'
import { fontAt, planZoom, stepSize } from './zoom-rule'

const MESLO_13 = '"MesloLGS-NF-Regular 13"'

describe('zoom rule', () => {
  it('keeps each session’s real old font across passes so zoom off restores it', () => {
    const live = new Set(['a', 'b'])
    const first = planZoom(16, null, {}, live, [{ id: 'a', tty: 'ttys001', font: MESLO_13 }])
    expect(first.changes).toEqual([{ session: 'a', font: '"MesloLGS-NF-Regular 16"' }])
    expect(first.old).toEqual({ a: MESLO_13 })

    // A tab opened from a zoomed tab starts at 16; its old font must be the real 13, not 16.
    const second = planZoom(18, 16, first.old, live, [
      { id: 'a', tty: 'ttys001', font: '"MesloLGS-NF-Regular 16"' },
      { id: 'b', tty: 'ttys002', font: '"MesloLGS-NF-Regular 16"' }
    ])
    expect(second.old).toEqual({ a: MESLO_13, b: MESLO_13 })
    expect(second.changes.map((c) => c.font)).toEqual([fontAt(MESLO_13, 18), fontAt(MESLO_13, 18)])

    // A closed session's old font is dropped.
    expect(planZoom(18, 18, second.old, new Set(['b']), []).old).toEqual({ b: MESLO_13 })
  })

  it('steps within the size list', () => {
    expect(stepSize(24, 1)).toBe(24)
    expect(stepSize(12, -1)).toBe(12)
    expect(stepSize(18, 1)).toBe(20)
    expect(stepSize(19, -1)).toBe(18)
  })
})
