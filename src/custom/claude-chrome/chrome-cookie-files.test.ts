import { mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createCookieFiles, type CookieCipher } from './chrome-cookie-files'

// The saved logins on disk: a temp folder and a fake cipher stand in for userData and safeStorage.

const claude = (who: string) => [
  { name: 'sessionKey', value: `sk-${who}`, domain: '.claude.ai', path: '/' }
]

let root = ''
let chromeDir = ''
let browserDir = ''

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'orca-cookie-files-'))
  chromeDir = join(root, 'custom-claude-chrome')
  browserDir = join(root, 'custom-claude-browser')
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

/** "enc:" + text; `unavailable` is a locked safeStorage, `broken` a key that no longer opens old files. */
function cipher(state: { unavailable?: boolean; broken?: boolean } = {}): CookieCipher {
  return {
    available: async () => !state.unavailable,
    encrypt: async (plain) => {
      if (state.unavailable) {
        throw new Error('secrets_unavailable')
      }
      return Buffer.from(`enc:${plain}`)
    },
    decrypt: async (data) => {
      const text = data.toString()
      if (state.unavailable || state.broken || !text.startsWith('enc:')) {
        throw new Error('decrypt failed')
      }
      return text.slice(4)
    }
  }
}

const files = (c: CookieCipher = cipher()) =>
  createCookieFiles({ dir: () => chromeDir, fallbackDir: () => browserDir, cipher: c })

describe('saved claude.ai logins', () => {
  it('round-trips a login and leaves no temp file behind', async () => {
    const f = files()
    expect(await f.save('a', claude('a'))).toBe(true)
    expect(await f.load('a')).toEqual({ kind: 'ok', cookies: claude('a') })
    expect(readdirSync(chromeDir)).toEqual(['a.cookies'])
  })

  it('reads a corrupt or empty file as no login, without throwing', async () => {
    const f = files()
    await f.save('a', claude('a'))
    writeFileSync(join(chromeDir, 'a.cookies'), 'enc:{not json')
    expect(await f.load('a')).toEqual({ kind: 'missing' })
    writeFileSync(join(chromeDir, 'a.cookies'), 'enc:{"0":1}')
    expect(await f.load('a')).toEqual({ kind: 'missing' })
    writeFileSync(join(chromeDir, 'a.cookies'), 'enc:[]')
    expect(await f.load('a')).toEqual({ kind: 'missing' })
    writeFileSync(join(chromeDir, 'a.cookies'), 'garbage')
    expect(await f.load('a')).toEqual({ kind: 'missing' })
  })

  it('says locked, not missing, while safeStorage cannot open anything', async () => {
    const state = { unavailable: false }
    const f = files(cipher(state))
    await f.save('a', claude('a'))
    state.unavailable = true
    expect(await f.load('a')).toEqual({ kind: 'locked' })
    expect(await f.save('a', claude('x'))).toBe(false)
    state.unavailable = false
    expect(await f.load('a')).toEqual({ kind: 'ok', cookies: claude('a') })
  })

  it('treats a file the current key cannot open as no login, so one sign-in replaces it', async () => {
    const state = { broken: false }
    const f = files(cipher(state))
    await f.save('a', claude('a'))
    state.broken = true
    expect(await f.load('a')).toEqual({ kind: 'missing' })
  })

  it('saves and loads claude.ai cookies only', async () => {
    const f = files()
    const mixed = [
      ...claude('a'),
      { name: 'sid', value: 'bank', domain: '.example.com', path: '/' },
      { name: 'x', value: 'y', domain: 'evilclaude.ai', path: '/' },
      { name: 'y', value: 'z', domain: 'claude.ai.evil.com', path: '/' },
      { name: 'cf', value: 'v', domain: 'api.claude.ai', path: '/' }
    ]
    await f.save('a', mixed)
    expect(await f.load('a')).toEqual({
      kind: 'ok',
      cookies: [...claude('a'), { name: 'cf', value: 'v', domain: 'api.claude.ai', path: '/' }]
    })
    // A file written by hand (or by an older Orca) is filtered on the way out too.
    writeFileSync(join(chromeDir, 'b.cookies'), `enc:${JSON.stringify(mixed.slice(1, 3))}`)
    expect(await f.load('b')).toEqual({ kind: 'missing' })
  })

  it('falls back to the other browser’s copy, and takes the newer of two', async () => {
    const chrome = files()
    const browser = createCookieFiles({
      dir: () => browserDir,
      fallbackDir: () => chromeDir,
      cipher: cipher()
    })
    await browser.save('a', claude('a-browser'))
    expect(await chrome.load('a')).toEqual({ kind: 'ok', cookies: claude('a-browser') })

    await chrome.save('b', claude('b-chrome-old'))
    await browser.save('b', claude('b-browser-new'))
    const old = new Date(Date.now() - 3_600_000)
    utimesSync(join(chromeDir, 'b.cookies'), old, old)
    expect(await chrome.load('b')).toEqual({ kind: 'ok', cookies: claude('b-browser-new') })
    expect(await browser.load('b')).toEqual({ kind: 'ok', cookies: claude('b-browser-new') })
    // The Orca browser reads Chrome's copy too.
    expect(await browser.load('c')).toEqual({ kind: 'missing' })
    await chrome.save('c', claude('c'))
    expect(await browser.load('c')).toEqual({ kind: 'ok', cookies: claude('c') })
  })

  it('keeps markers, and a missing folder reads as no marker', async () => {
    const f = files()
    expect(f.readMarker('bound')).toBeNull()
    f.writeMarker('bound', 'a')
    expect(f.readMarker('bound')).toBe('a')
    f.writeMarker('bound', null)
    expect(f.readMarker('bound')).toBeNull()
  })
})
