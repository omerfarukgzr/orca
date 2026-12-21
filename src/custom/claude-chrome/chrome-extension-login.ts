import { customLog } from '../event-log/custom-log'
import {
  chromeButtons,
  chromeClick,
  chromeCloseTab,
  chromeRunJs,
  chromeTabIds,
  type Scripted
} from './chrome-applescript'
import {
  LOG_IN_JS,
  LOG_OUT_STEP_JS,
  LOGIN_STATE_JS,
  parseExtensionLogin,
  type ExtensionLogin
} from '../claude-extension-page'
import { askExtension } from './chrome-ext-link'
import {
  authorizeLabel,
  consentVerdict,
  type Consent,
  type ScriptError
} from './chrome-switch-plan'

// Claude in Chrome keeps its own login: its options page is opened in the background and its
// buttons pressed in Cave's order (ChromeSessionSwitcher.pressLoginButtons): Log out → Log in →
// Authorize on the consent page, only when the page names the target's e-mail.

const CLAUDE_EXTENSION = 'fcoeoabgfenejglbffodgkkbkcdhcgfn'
export const OPTIONS_PREFIX = `chrome-extension://${CLAUDE_EXTENSION}/options.html`
export const AUTHORIZE_PREFIX = 'https://claude.ai/oauth/authorize'
const LOG = 'claude-account-switch'

/** Chrome as Orca drives it: AppleScript and the bridge. Tests hand in a fake one. */
export type ChromeDriver = {
  tabIds: (prefix: string) => Promise<Scripted<number[]>>
  runJs: (tab: number, js: string) => Promise<Scripted<string>>
  buttons: (tab: number) => Promise<Scripted<string[]>>
  click: (tab: number, label: string) => Promise<void>
  closeTab: (tab: number) => Promise<void>
  openOptions: () => Promise<unknown>
  sleep: (ms: number) => Promise<void>
  now: () => number
}

const realChrome: ChromeDriver = {
  tabIds: chromeTabIds,
  runJs: chromeRunJs,
  buttons: chromeButtons,
  click: chromeClick,
  closeTab: chromeCloseTab,
  openOptions: () => askExtension({ cmd: 'claude_extension_open', active: false }),
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  now: () => Date.now()
}

/** Stops early with Chrome's refusal: no permission or no JavaScript from Apple Events. */
class Refused extends Error {
  constructor(readonly step: ScriptError) {
    super(step)
  }
}

function unwrap<T>(r: Scripted<T>, fallback: T): T {
  if (r.ok) {
    return r.value
  }
  if (r.error === 'automation_denied' || r.error === 'no_javascript' || r.error === 'not_running') {
    throw new Refused(r.error)
  }
  return fallback
}

/** Null when Claude in Chrome ended up signed in, else the step it stopped at (logged, never the page text). */
export async function pressChromeLoginButtons(
  email: string,
  superseded: () => boolean,
  chrome: ChromeDriver = realChrome
): Promise<string | null> {
  const sleep = chrome.sleep
  const poll = async <T>(seconds: number, check: () => Promise<T | null>): Promise<T | null> => {
    const deadline = chrome.now() + seconds * 1000
    while (chrome.now() < deadline) {
      const value = await check()
      if (value !== null) {
        return value
      }
      await sleep(400)
    }
    return null
  }
  const tabs = async (prefix: string): Promise<number[]> => unwrap(await chrome.tabIds(prefix), [])
  const loginState = async (tab: number): Promise<ExtensionLogin | null> =>
    parseExtensionLogin(unwrap(await chrome.runJs(tab, LOGIN_STATE_JS), ''))
  const buttons = async (tab: number): Promise<string[]> => unwrap(await chrome.buttons(tab), [])
  let page: number | null = null
  try {
    const before = await tabs(OPTIONS_PREFIX)
    await chrome.openOptions()
    page = await poll(
      12,
      async () => (await tabs(OPTIONS_PREFIX)).find((id) => !before.includes(id)) ?? null
    )
    if (page === null) {
      return 'options_tab'
    }
    const options = page
    const first = await poll(12, () => loginState(options))
    if (!first) {
      return 'options_buttons'
    }
    if (first === 'in') {
      const out = await poll(12, async () => {
        if ((await loginState(options)) === 'out') {
          return true
        }
        await chrome.runJs(options, LOG_OUT_STEP_JS)
        return null
      })
      if (!out) {
        return 'log_out'
      }
    }
    if (superseded()) {
      return 'superseded'
    }
    // A consent page left open by an older switch (or in another profile) is never the one to press.
    const staleConsent = await tabs(AUTHORIZE_PREFIX)
    await chrome.runJs(options, LOG_IN_JS)
    const consent = await poll(
      12,
      async () => (await tabs(AUTHORIZE_PREFIX)).find((id) => !staleConsent.includes(id)) ?? null
    )
    if (consent === null) {
      return 'consent_tab'
    }
    // The page can show its button before it reacts and the account line can load late: keep trying until it goes.
    let last: { buttons: string[]; verdict: Consent } = { buttons: [], verdict: 'wait' }
    const closed = await poll(20, async () => {
      if (superseded()) {
        return false
      }
      if (!(await tabs(AUTHORIZE_PREFIX)).includes(consent)) {
        return true
      }
      const text = unwrap(await chrome.runJs(consent, 'document.body.innerText'), '')
      const shown = await buttons(consent)
      last = { buttons: shown, verdict: consentVerdict(text, shown, email) }
      const label = authorizeLabel(shown)
      if (last.verdict === 'authorize' && label) {
        await chrome.click(consent, label)
        await sleep(2000)
      }
      return null
    })
    if (!closed) {
      // Button labels only, never the page text; a label with an address in it stays out too.
      customLog(LOG, 'chrome consent stuck', {
        verdict: last.verdict,
        buttons: last.buttons.filter((b) => !b.includes('@')).slice(0, 12)
      })
      return superseded() ? 'superseded' : 'consent_page'
    }
    // A closed consent tab does not prove a sign-in: a stale one closes too and leaves the extension signed out.
    await sleep(2000)
    await chrome.runJs(options, 'location.reload(); "ok"')
    await sleep(1000)
    return (await poll(12, async () => ((await loginState(options)) === 'in' ? true : null)))
      ? null
      : 'not_signed_in'
  } catch (error) {
    if (error instanceof Refused) {
      return error.step
    }
    throw error
  } finally {
    if (page !== null) {
      void chrome.closeTab(page)
    }
  }
}

/** Is a consent page still open in Chrome? Decides which manual step the menu asks for. */
export async function chromeConsentOpen(): Promise<boolean> {
  const r = await chromeTabIds(AUTHORIZE_PREFIX)
  return r.ok && r.value.length > 0
}
