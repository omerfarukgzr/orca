import { describe, expect, it } from 'vitest'
import { decodeKeychainText, parseCaveSavedBlob } from './import-cave-accounts'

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
