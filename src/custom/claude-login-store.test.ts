import { describe, expect, it, vi } from 'vitest'

vi.mock('@orca/process-host', () => ({ runProcess: vi.fn() }))
vi.mock('../main/macos-keychain/generic-password', () => ({
  readKeychainPassword: vi.fn()
}))

import {
  credsOf,
  decodeKeychainText,
  isFresh,
  mergeRefresh,
  parseBlob,
  sameTokens
} from './claude-login-store'

describe('claude-login-store', () => {
  it('reads plain and hex-encoded Keychain values', () => {
    const sample = JSON.stringify({
      claudeAiOauth: { refreshToken: 'r', accessToken: 'a' }
    })
    const hex = Buffer.from(sample, 'utf8').toString('hex')
    expect(decodeKeychainText(hex)).toBe(sample)
    expect(credsOf(parseBlob(hex))?.refreshToken).toBe('r')
    expect(parseBlob('not json')).toBeNull()
    expect(credsOf({ claudeAiOauth: { accessToken: 'a' } })).toBeNull()
  })

  it('treats a token as fresh only with the margin left', () => {
    const now = 1_000_000
    expect(isFresh({ accessToken: 'a', expiresAt: now + 120_000 }, 60_000, now)).toBe(true)
    expect(isFresh({ accessToken: 'a', expiresAt: now + 30_000 }, 60_000, now)).toBe(false)
    expect(isFresh({ expiresAt: now + 120_000 }, 0, now)).toBe(false)
  })

  it('merges a refresh answer and keeps other fields', () => {
    const now = 1_000_000
    const next = mergeRefresh(
      {
        accessToken: 'old',
        refreshToken: 'r1',
        subscriptionType: 'max',
        scopes: ['a']
      },
      {
        access_token: 'new',
        refresh_token: 'r2',
        expires_in: 3600,
        scope: 'a b'
      },
      now
    )
    expect(next).toEqual({
      accessToken: 'new',
      refreshToken: 'r2',
      expiresAt: now + 3_600_000,
      subscriptionType: 'max',
      scopes: ['a', 'b']
    })
    expect(() => mergeRefresh({}, { error: 'x' })).toThrow()
  })

  it('compares both tokens', () => {
    expect(
      sameTokens({ accessToken: 'a', refreshToken: 'r' }, { accessToken: 'a', refreshToken: 'r' })
    ).toBe(true)
    expect(
      sameTokens({ accessToken: 'a', refreshToken: 'r' }, { accessToken: 'a', refreshToken: 'x' })
    ).toBe(false)
    expect(sameTokens(null, null)).toBe(false)
  })
})
