import { describe, expect, it } from 'vitest'
import { difference, likely, sameShape, surest } from './picture-match'

const flat = (value: number) => ({
  width: 2,
  height: 2,
  data: new Uint8ClampedArray(16).fill(value)
})

describe('picture-match', () => {
  it('takes a rounded thumbnail as the same shape, and another shape as another picture', () => {
    expect(sameShape({ width: 295, height: 136 }, { width: 1600, height: 738 })).toBe(true)
    expect(sameShape({ width: 1160, height: 272 }, { width: 1200, height: 281 })).toBe(true)
    expect(sameShape({ width: 295, height: 136 }, { width: 1600, height: 900 })).toBe(false)
  })

  it('measures the mean difference', () => {
    expect(difference(flat(10), flat(14))).toBe(4)
    expect(difference(flat(10), { width: 1, height: 1, data: new Uint8ClampedArray(4) })).toBe(
      Infinity
    )
  })

  it('keeps the look-alikes of the best, best first', () => {
    const scored = [
      { picture: 'far', difference: 40 },
      { picture: 'near', difference: 1.5 },
      { picture: 'best', difference: 0.5 },
      { picture: 'other', difference: 4 }
    ]
    expect(likely(scored)).toEqual(['best', 'near'])
    expect(likely([{ picture: 'far', difference: 40 }])).toEqual([])
    expect(likely([])).toEqual([])
  })

  it('tells look-alikes apart by the one spot they differ in, and guesses at nothing', () => {
    const noisy = flat(103)
    const marked = flat(100)
    marked.data[5] = 250
    const markedNoisy = flat(103)
    markedNoisy.data[5] = 245
    const lookAlikes = [
      { picture: 'plain', pixels: flat(100) },
      { picture: 'marked', pixels: marked }
    ]
    expect(surest(noisy, lookAlikes)).toBe('plain')
    expect(surest(markedNoisy, lookAlikes)).toBe('marked')
    expect(surest(noisy, [...lookAlikes, { picture: 'twin', pixels: flat(101) }])).toBeNull()
    expect(surest(noisy, [])).toBeNull()
  })
})
