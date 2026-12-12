import { describe, expect, it } from 'vitest'
import {
  decodeKeychainText,
  parseCaveSavedBlob,
  shouldSyncCaveCredentials
} from './import-cave-accounts'

describe('import-cave-accounts parsing', () => {
  it('decodes plain JSON and hex-encoded non-ASCII Keychain values', () => {
    const sample = JSON.stringify({
      claudeAiOauth: { accessToken: 'tok' },
      oauthAccount: { emailAddress: 'omer@example.com', displayName: 'Ömer' }
    })
    const hex = Buffer.from(sample, 'utf8').toString('hex')
    expect(decodeKeychainText(hex)).toBe(sample)
    expect(decodeKeychainText(sample)).toBe(sample)
    expect(parseCaveSavedBlob(hex)?.oauthAccount.emailAddress).toBe('omer@example.com')
  })

  it('rejects malformed blobs without both claudeAiOauth and oauthAccount', () => {
    expect(parseCaveSavedBlob('{"claudeAiOauth":{}}')).toBeNull()
    expect(parseCaveSavedBlob('not-json')).toBeNull()
  })
})

describe('shouldSyncCaveCredentials', () => {
  const cave = { accessToken: 'a2', refreshToken: 'r2', expiresAt: 2000 }
  it('replaces a rotated-away Orca copy with Cave’s newer login', () => {
    expect(
      shouldSyncCaveCredentials(cave, { accessToken: 'a1', refreshToken: 'r1', expiresAt: 1000 })
    ).toBe(true)
    expect(shouldSyncCaveCredentials(cave, null)).toBe(true)
  })
  it('keeps an identical or newer Orca login', () => {
    expect(shouldSyncCaveCredentials(cave, { ...cave })).toBe(false)
    expect(
      shouldSyncCaveCredentials(cave, { accessToken: 'a3', refreshToken: 'r3', expiresAt: 3000 })
    ).toBe(false)
    expect(shouldSyncCaveCredentials({ accessToken: 'a' }, null)).toBe(false)
  })
})
