import { describe, expect, it, vi } from 'vitest'

vi.mock('../event-log/custom-log', () => ({ customLog: vi.fn() }))
vi.mock('./chrome-ext-link', () => ({ askExtension: vi.fn() }))

import { LOG_IN_JS, LOG_OUT_STEP_JS, LOGIN_STATE_JS } from '../claude-extension-page'
import type { Scripted } from './chrome-applescript'
import {
  AUTHORIZE_PREFIX,
  OPTIONS_PREFIX,
  pressChromeLoginButtons,
  type ChromeDriver
} from './chrome-extension-login'

// Claude in Chrome's sign-in pressed through a fake AppleScript: Chrome's tabs by URL, the options
// page's login state and the consent pages, each naming the account it would authorize.

type Tab = { url: string; email?: string }

function fakeChrome(opts: { staleConsent?: Tab } = {}) {
  const tabs = new Map<number, Tab>()
  let nextId = 100
  let extension: 'in' | 'out' = 'in'
  let clock = 0
  let consentComing = false
  const clicked: { tab: number; email?: string }[] = []
  if (opts.staleConsent) {
    tabs.set(1, opts.staleConsent)
  }
  const ok = <T>(value: T): Scripted<T> => ({ ok: true, value })
  const driver: ChromeDriver = {
    tabIds: async (prefix) =>
      ok([...tabs].filter(([, t]) => t.url.startsWith(prefix)).map(([id]) => id)),
    runJs: async (tab, js) => {
      const t = tabs.get(tab)
      if (!t) {
        return { ok: false, error: 'failed' }
      }
      if (js === LOGIN_STATE_JS) {
        return ok(extension)
      }
      if (js === LOG_OUT_STEP_JS) {
        extension = 'out'
        return ok('ok')
      }
      if (js === LOG_IN_JS) {
        // The extension opens a fresh consent page for the account Chrome's claude.ai is on, a moment later.
        consentComing = true
        return ok('ok')
      }
      if (js === 'document.body.innerText') {
        return ok(`Claude in Chrome wants access\n${t.email ?? ''}`)
      }
      return ok('ok')
    },
    buttons: async (tab) =>
      ok(tabs.get(tab)?.url.startsWith(AUTHORIZE_PREFIX) ? ['Authorize'] : []),
    click: async (tab) => {
      const t = tabs.get(tab)
      clicked.push({ tab, email: t?.email })
      // Authorizing a stale page's state does nothing; the fresh one signs the extension in.
      if (t?.url.includes('state=new')) {
        tabs.delete(tab)
        extension = 'in'
      }
    },
    closeTab: async (tab) => {
      tabs.delete(tab)
    },
    openOptions: async () => {
      tabs.set(nextId++, { url: OPTIONS_PREFIX })
    },
    sleep: async (ms) => {
      clock += ms
      if (consentComing) {
        consentComing = false
        tabs.set(nextId++, { url: `${AUTHORIZE_PREFIX}?state=new`, email: 'veli@example.com' })
      }
    },
    now: () => clock
  }
  return { driver, clicked, tabs }
}

describe('pressChromeLoginButtons', () => {
  it('signs Claude in Chrome in for the target', async () => {
    const chrome = fakeChrome()
    expect(await pressChromeLoginButtons('veli@example.com', () => false, chrome.driver)).toBeNull()
    expect(chrome.clicked).toEqual([{ tab: 101, email: 'veli@example.com' }])
  })

  it('never presses a consent page an older switch left open', async () => {
    // A → B left B's consent page open; now the switch is to... B again, with a stale state.
    const chrome = fakeChrome({
      staleConsent: { url: `${AUTHORIZE_PREFIX}?state=old`, email: 'veli@example.com' }
    })
    expect(await pressChromeLoginButtons('veli@example.com', () => false, chrome.driver)).toBeNull()
    expect(chrome.clicked.map((c) => c.tab)).not.toContain(1)
  })

  it('never authorizes a consent page of another account', async () => {
    const chrome = fakeChrome()
    expect(await pressChromeLoginButtons('ali@example.com', () => false, chrome.driver)).toBe(
      'consent_page'
    )
    expect(chrome.clicked).toEqual([])
  })
})
