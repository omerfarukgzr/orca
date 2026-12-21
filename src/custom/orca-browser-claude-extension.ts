// Why type-only: Orca loads its browser on first use; runtime imports happen inside bindClaudeExtension.
import type * as TabModel from '../main/browser/extensions/tabs-and-windows/browser-extension-tab-model'
import {
  LOG_IN_JS,
  LOG_OUT_STEP_JS,
  LOGIN_STATE_JS,
  parseExtensionLogin,
  type ExtensionLogin
} from './claude-extension-page'

// Claude in Chrome keeps its own login; Orca presses its buttons the way Cave does in Chrome (ChromeSessionSwitcher).
const EXTENSION_ID = 'fcoeoabgfenejglbffodgkkbkcdhcgfn'
const OPTIONS_PREFIX = `chrome-extension://${EXTENSION_ID}/options.html`
const AUTHORIZE_PREFIX = 'https://claude.ai/oauth/authorize'
const AUTHORIZE_LABELS = ['Authorize', 'Yetkilendir']

export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

async function poll<T>(seconds: number, check: () => Promise<T | null>): Promise<T | null> {
  const deadline = Date.now() + seconds * 1000
  while (Date.now() < deadline) {
    const value = await check()
    if (value !== null) {
      return value
    }
    await sleep(400)
  }
  return null
}

const BUTTONS_JS = `JSON.stringify([...document.querySelectorAll("button,a")].map(b=>b.innerText.trim()).filter(Boolean))`
const clickJs = (label: string): string =>
  `[...document.querySelectorAll("button,a")].find(b=>b.innerText.trim()===${JSON.stringify(label)})?.click(); "ok"`

async function buttons(contents: Electron.WebContents): Promise<string[]> {
  try {
    return JSON.parse(await contents.executeJavaScript(BUTTONS_JS)) as string[]
  } catch {
    return []
  }
}

const loginState = async (contents: Electron.WebContents): Promise<ExtensionLogin | null> =>
  parseExtensionLogin(await contents.executeJavaScript(LOGIN_STATE_JS).catch(() => ''))

function consentTab(
  sess: Electron.Session,
  listBrowserExtensionTabs: typeof TabModel.listBrowserExtensionTabs
): Electron.WebContents | null {
  return (
    listBrowserExtensionTabs(sess)
      .map((t) => t.contents)
      .find((c) => !c.isDestroyed() && c.getURL().startsWith(AUTHORIZE_PREFIX)) ?? null
  )
}

/** Cave's pressLoginButtons: options page → Log out → Log in → authorize the target's consent page.
 *  Nil when Claude in Chrome ended up signed in, else the step it stopped at. */
export async function bindClaudeExtension(
  sess: Electron.Session,
  email: string,
  superseded: () => boolean
): Promise<string | null> {
  if (!sess.extensions.getExtension(EXTENSION_ID)) {
    return 'no_extension'
  }
  const [
    { closeBrowserExtensionTab, listBrowserExtensionTabs, resolveBrowserExtensionTab },
    tabOpen
  ] = await Promise.all([
    import('../main/browser/extensions/tabs-and-windows/browser-extension-tab-model'),
    import('../main/browser/extensions/tabs-and-windows/browser-extension-tab-open')
  ])
  const { openBrowserExtensionTab } = tabOpen
  const tabId = await openBrowserExtensionTab('default', OPTIONS_PREFIX, { active: false }).catch(
    () => null
  )
  const entry = tabId === null ? null : resolveBrowserExtensionTab(tabId)
  if (!entry) {
    return 'options_tab'
  }
  const page = entry.contents
  try {
    const first = await poll(12, () => loginState(page))
    if (!first) {
      return 'options_buttons'
    }
    if (first === 'in') {
      const out = await poll(12, async () => {
        if ((await loginState(page)) === 'out') {
          return true
        }
        await page.executeJavaScript(LOG_OUT_STEP_JS).catch(() => {})
        return null
      })
      if (!out) {
        return 'log_out'
      }
    }
    if (superseded()) {
      return 'superseded'
    }
    await page.executeJavaScript(LOG_IN_JS).catch(() => {})
    const consent = await poll(12, async () => consentTab(sess, listBrowserExtensionTabs))
    if (!consent) {
      return 'consent_tab'
    }
    const closed = await poll(20, async () => {
      if (superseded()) {
        return false
      }
      if (consent.isDestroyed() || !consent.getURL().startsWith(AUTHORIZE_PREFIX)) {
        return true
      }
      const text = String(
        await consent.executeJavaScript('document.body.innerText').catch(() => '')
      )
      const shown = await buttons(consent)
      const authorize = AUTHORIZE_LABELS.find((l) => shown.includes(l))
      // Only the account Claude Code just switched to may be authorized (Cave's BrowserSession.consent).
      if (authorize && text.toLowerCase().includes(email.toLowerCase())) {
        await consent.executeJavaScript(clickJs(authorize)).catch(() => {})
        await sleep(2000)
      }
      return null
    })
    if (!closed) {
      return 'consent_page'
    }
    await sleep(2000)
    page.reload()
    await sleep(1000)
    return (await poll(12, async () => ((await loginState(page)) === 'in' ? true : null)))
      ? null
      : 'not_signed_in'
  } finally {
    const live = tabId === null ? null : resolveBrowserExtensionTab(tabId)
    if (live) {
      void closeBrowserExtensionTab(live).catch(() => {})
    }
  }
}
