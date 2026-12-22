import { describe, expect, it } from 'vitest'
import { landingsOf, noteLanding } from './landed-urls'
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

it('remembers where a redirected address landed, per page', () => {
  noteLanding('p1', 'https://a.test/app', 'https://a.test/login')
  noteLanding('p2', 'https://a.test/other', 'https://a.test/other/')
  expect(landingsOf('https://a.test/app/')).toEqual({ p1: 'https://a.test/login' })
  expect(landingsOf('https://a.test/other')).toEqual({})
})
