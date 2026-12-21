import { describe, expect, it } from 'vitest'
import { peerPids } from './chrome-peer-check'
import {
  allowsExtension,
  chromeFailureText,
  claudeCookiesOnly,
  classifyScriptError,
  consentVerdict,
  isClaudeCookieDomain,
  keepsPending,
  planSwitch,
  resolveAccount,
  type ChromeStep
} from './chrome-switch-plan'

const known = [
  { id: 'a-uuid', email: 'Ali@example.com' },
  { id: 'b-uuid', email: 'veli@example.com' }
]

describe('planSwitch', () => {
  it('keeps a browser already on the target', () => {
    expect(planSwitch(true, 'a-uuid', 'a-uuid')).toEqual({ kind: 'keep' })
  })

  it('refuses to overwrite a session no known account owns', () => {
    expect(planSwitch(true, null, 'a-uuid')).toEqual({ kind: 'refuse' })
  })

  it('saves the current owner before loading the target, and saves nothing without a session', () => {
    expect(planSwitch(true, 'b-uuid', 'a-uuid')).toEqual({ kind: 'swap', saveAs: 'b-uuid' })
    expect(planSwitch(false, null, 'a-uuid')).toEqual({ kind: 'swap', saveAs: null })
  })

  it('restores the target when claude.ai names it without a session cookie', () => {
    expect(planSwitch(false, 'a-uuid', 'a-uuid')).toEqual({ kind: 'swap', saveAs: null })
  })
})

describe('resolveAccount', () => {
  it('matches by id, then by e-mail case-insensitively', () => {
    expect(resolveAccount({ id: 'b-uuid', email: 'x@y.z' }, known)).toBe('b-uuid')
    expect(resolveAccount({ id: 'other', email: 'ali@EXAMPLE.com' }, known)).toBe('a-uuid')
    expect(resolveAccount({ id: 'other', email: 'nobody@example.com' }, known)).toBeNull()
    expect(resolveAccount(null, known)).toBeNull()
  })
})

describe('consentVerdict', () => {
  it('authorizes only the target account, in English or Turkish', () => {
    const page = 'Claude in Chrome wants access\nali@example.com'
    expect(consentVerdict(page, ['Cancel', 'Authorize'], 'Ali@example.com')).toBe('authorize')
    expect(consentVerdict(page, ['İptal', 'Yetkilendir'], 'ali@example.com')).toBe('authorize')
  })

  it('never authorizes another account', () => {
    expect(consentVerdict('Signed in as veli@example.com', ['Authorize'], 'ali@example.com')).toBe(
      'wrongAccount'
    )
  })

  it('matches whole addresses only and refuses a page that also names another one', () => {
    const btn = ['Authorize']
    expect(consentVerdict('xali@example.com', btn, 'ali@example.com')).toBe('wrongAccount')
    expect(consentVerdict('ali@example.com.tr', btn, 'ali@example.com')).toBe('wrongAccount')
    expect(consentVerdict('Signed in as ali@example.com.', btn, 'ali@example.com')).toBe(
      'authorize'
    )
    expect(
      consentVerdict('ali@example.com\nSwitch to veli@example.com', btn, 'ali@example.com')
    ).toBe('wrongAccount')
  })

  it('waits while the button or the account line is missing', () => {
    expect(consentVerdict('ali@example.com', ['Cancel'], 'ali@example.com')).toBe('wait')
    expect(consentVerdict('Loading…', ['Authorize'], 'ali@example.com')).toBe('wait')
  })
})

describe('allowsExtension', () => {
  const origin = 'chrome-extension://ebecefabekpnfjlmcnehlkhinggojfpo'

  it('accepts only the bridge extension on loopback', () => {
    expect(allowsExtension(origin, '127.0.0.1')).toBe(true)
    expect(allowsExtension(origin, '::ffff:127.0.0.1')).toBe(true)
    expect(allowsExtension(origin, '::1')).toBe(true)
    expect(allowsExtension(origin, '192.168.1.5')).toBe(false)
    expect(allowsExtension('chrome-extension://otherextensionid', '127.0.0.1')).toBe(false)
    expect(allowsExtension('https://claude.ai', '127.0.0.1')).toBe(false)
    expect(allowsExtension(undefined, '127.0.0.1')).toBe(false)
  })
})

describe('classifyScriptError', () => {
  it('tells a missing permission from JavaScript turned off', () => {
    expect(
      classifyScriptError(
        'execution error: Not authorized to send Apple events to Google Chrome. (-1743)'
      )
    ).toBe('automation_denied')
    expect(
      classifyScriptError(
        'execution error: Google Chrome got an error: Executing JavaScript through AppleScript is turned off. (12)'
      )
    ).toBe('no_javascript')
    expect(
      classifyScriptError('Google Chrome got an error: Application isn’t running. (-600)')
    ).toBe('not_running')
    expect(classifyScriptError('something else (-1728)')).toBe('failed')
  })
})

describe('chromeFailureText', () => {
  const steps: ChromeStep[] = [
    'port_busy',
    'no_extension',
    'unknown_browser_account',
    'save_failed',
    'store_locked',
    'write_failed',
    'sign_in_timeout',
    'consent_open',
    'extension_manual',
    'automation_denied',
    'no_javascript',
    'not_running',
    'failed'
  ]

  it('starts every failure with the same words and names the target where the user signs in', () => {
    for (const step of steps) {
      expect(chromeFailureText(step, 'ali@example.com')).toMatch(/^Chrome takip etmedi: \S/)
    }
    for (const step of ['sign_in_timeout', 'consent_open', 'extension_manual'] as const) {
      expect(chromeFailureText(step, 'ali@example.com')).toContain('ali@example.com')
    }
  })

  it('keeps only retryable failures pending', () => {
    expect(steps.filter(keepsPending)).toEqual(['no_extension', 'save_failed', 'write_failed'])
  })
})

describe('claude.ai cookies only', () => {
  it('keeps claude.ai and its subdomains, nothing that only looks like it', () => {
    expect(isClaudeCookieDomain('claude.ai')).toBe(true)
    expect(isClaudeCookieDomain('.claude.ai')).toBe(true)
    expect(isClaudeCookieDomain('API.Claude.ai')).toBe(true)
    expect(isClaudeCookieDomain('evilclaude.ai')).toBe(false)
    expect(isClaudeCookieDomain('claude.ai.evil.com')).toBe(false)
    expect(isClaudeCookieDomain('anthropic.com')).toBe(false)
    expect(isClaudeCookieDomain(undefined)).toBe(false)
    expect(claudeCookiesOnly([{ domain: '.claude.ai' }, { domain: 'x.com' }, null, 'a'])).toEqual([
      { domain: '.claude.ai' }
    ])
    expect(claudeCookiesOnly({ domain: 'claude.ai' })).toEqual([])
  })
})

describe('peerPids', () => {
  it('finds the process holding the client end, never our own server end', () => {
    const out = [
      'p100',
      'n127.0.0.1:5200->127.0.0.1:61234',
      'p200',
      'n127.0.0.1:61234->127.0.0.1:5200',
      'p300',
      'n127.0.0.1:61235->127.0.0.1:5200',
      ''
    ].join('\n')
    expect(peerPids(out, 61234, 100)).toEqual([200])
    expect(peerPids(out, 61234, 200)).toEqual([])
    expect(peerPids('', 61234, 100)).toEqual([])
  })
})
