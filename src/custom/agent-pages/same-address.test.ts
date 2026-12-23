import { describe, expect, it } from 'vitest'
import { isSameAddress } from './same-address'

const ARTIFACT = 'https://claude.ai/artifact/abc'

describe('isSameAddress', () => {
  it.each([
    ['localhost:3000', 'http://localhost:3000/'],
    ['https://a.test/x/', 'https://a.test/x'],
    ['https://a.test/x?q=1#/r', 'https://a.test/x?q=1#/r'],
    [ARTIFACT, `${ARTIFACT}?sk=1#page-2`],
    [`${ARTIFACT}#page-2`, `${ARTIFACT}?sk=1#page-2`]
  ])('%s is open as %s', (requested, open) => {
    expect(isSameAddress(requested, open)).toBe(true)
  })

  it.each([
    ['https://a.test/#/one', 'https://a.test/#/two'],
    ['https://a.test/', 'https://a.test/#/two'],
    ['https://a.test/?q=1', 'https://a.test/'],
    ['http://a.test/', 'https://a.test/'],
    [`${ARTIFACT}#play-X`, `${ARTIFACT}?sk=1#page-2`],
    [ARTIFACT, 'https://claude.ai/artifact/other'],
    ['about:blank', 'about:blank'],
    ['', '']
  ])('%s is not %s', (requested, open) => {
    expect(isSameAddress(requested, open)).toBe(false)
  })
})
