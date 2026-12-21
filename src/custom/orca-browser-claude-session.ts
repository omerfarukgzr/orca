import { app, BrowserWindow, session, type Cookie } from 'electron'
import { ORCA_BROWSER_PARTITION } from '../shared/browser/browser-session-partition'
import { existsSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { getLoadedBrowserHub, whenBrowserHubLoaded } from '../main/browser/hub/browser-hub-loader'
import { UNBOUND } from './claude-extension-page'
import { activeClaudeAccountUuid } from './claude-account-switch'
import { createCookieFiles } from './claude-chrome/chrome-cookie-files'
import {
  browserCookieDir,
  chromeCookieDir,
  knownClaudeAccounts,
  safeStorageCipher
} from './claude-chrome/chrome-cookie-store'
import { claudeCookiesOnly, resolveAccount } from './claude-chrome/chrome-switch-plan'
import { isCustomFeatureEnabled } from './features'

// Orca's browser follows Claude Code's account the way Cave makes Chrome follow it (Cave D-chrome-9):
// claude.ai cookies are kept per account and swapped in, then Claude in Chrome is logged in again.
// The cookie files are Chrome's format (chrome-cookie-files.ts): each side reads the other's copy too.
const PROFILE_ID = 'default'
const WATCH_MS = 2_000
const STARTUP_DELAY_MS = 20_000
const SIGN_IN_TIMEOUT_MS = 300_000
const SIGN_IN_POLL_MS = 3_000
const LOG = '[custom:browser-claude]'

type BrowserAccount = { rejected: true } | { id: string | null; email: string | null } | null

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

// Why dynamic: Orca loads its browser only on first use; a static edge here would pull it into startup.
async function browserModules() {
  const [sessions, tabs, extension] = await Promise.all([
    import('../main/browser/extensions/profile-sessions/browser-extension-session-loader'),
    import('../main/browser/extensions/tabs-and-windows/browser-extension-tab-model'),
    import('./orca-browser-claude-extension')
  ])
  return {
    getBrowserExtensionSessionForProfile: sessions.getBrowserExtensionSessionForProfile,
    listBrowserExtensionTabs: tabs.listBrowserExtensionTabs,
    bindClaudeExtension: extension.bindClaudeExtension
  }
}
type BrowserModules = Awaited<ReturnType<typeof browserModules>>

const cookieFiles = createCookieFiles({
  dir: browserCookieDir,
  fallbackDir: chromeCookieDir,
  cipher: safeStorageCipher
})

const accountOf = (account: BrowserAccount, known: { id: string; email: string }[]) =>
  account && !('rejected' in account) ? resolveAccount(account, known) : null

const readBound = (): string | null => cookieFiles.readMarker('bound')
const writeBound = (id: string): void => cookieFiles.writeMarker('bound', id)
const sessionKeyOf = (cookies: Cookie[]): string | null =>
  cookies.find((c) => c.name === 'sessionKey')?.value ?? null

/** claude.ai's own answer about the login, asked from a hidden claude.ai page so the request is a browser's. */
async function readBrowserAccount(sess: Electron.Session): Promise<BrowserAccount> {
  const win = new BrowserWindow({
    show: false,
    webPreferences: { session: sess }
  })
  try {
    await win.loadURL('https://claude.ai/robots.txt')
    return (await win.webContents.executeJavaScript(`fetch('/api/account', { cache: 'no-store' })
      .then(async (r) => r.status === 401 || r.status === 403 ? { rejected: true }
        : r.ok ? r.json().then((a) => ({ id: a.uuid || null, email: a.email_address || null })) : null)
      .catch(() => null)`)) as BrowserAccount
  } catch {
    return null
  } finally {
    win.destroy()
  }
}

const cookieUrl = (c: Cookie): string =>
  `https://${(c.domain ?? 'claude.ai').replace(/^\./, '')}${c.path ?? '/'}`

async function writeCookies(
  sess: Electron.Session,
  cookies: Cookie[],
  { listBrowserExtensionTabs }: BrowserModules
): Promise<number> {
  const old = claudeCookiesOnly(await sess.cookies.get({ domain: 'claude.ai' })) as Cookie[]
  await Promise.all(old.map((c) => sess.cookies.remove(cookieUrl(c), c.name).catch(() => {})))
  let failed = 0
  for (const c of claudeCookiesOnly(cookies) as Cookie[]) {
    await sess.cookies
      .set({
        url: cookieUrl(c),
        name: c.name,
        value: c.value,
        path: c.path,
        secure: c.secure,
        httpOnly: c.httpOnly,
        sameSite: c.sameSite,
        ...(c.hostOnly ? {} : { domain: c.domain }),
        ...(!c.session && c.expirationDate ? { expirationDate: c.expirationDate } : {})
      })
      .catch(() => failed++)
  }
  for (const tab of listBrowserExtensionTabs(sess)) {
    if (tab.contents.getURL().startsWith('https://claude.ai')) {
      tab.contents.reload()
    }
  }
  return failed
}

/** A first sign-in on the Orca browser: waits for the user to sign in to the target, then keeps it. */
async function waitForSignIn(
  sess: Electron.Session,
  target: string,
  known: { id: string; email: string }[],
  superseded: () => boolean
): Promise<boolean> {
  const deadline = Date.now() + SIGN_IN_TIMEOUT_MS
  let lastKey: string | null = null
  while (Date.now() < deadline && !superseded()) {
    await sleep(SIGN_IN_POLL_MS)
    const cookies = await sess.cookies.get({ domain: 'claude.ai' })
    const key = sessionKeyOf(cookies)
    // Asked again only once the login changed: each ask is a hidden claude.ai page.
    if (key && key !== lastKey && !superseded()) {
      lastKey = key
      if (accountOf(await readBrowserAccount(sess), known) === target) {
        const after = await sess.cookies.get({ domain: 'claude.ai' })
        return sessionKeyOf(after) === key && (await cookieFiles.save(target, after))
      }
    }
  }
  return false
}

/** False when the browser is not up yet, so the watcher tries again. */
async function follow(target: string, run: number, current: () => number): Promise<boolean> {
  const superseded = (): boolean => run !== current()
  const modules = await browserModules()
  const { getBrowserExtensionSessionForProfile, bindClaudeExtension } = modules
  // Without extensions the profile is never attached; its cookies still live in the default partition.
  const sess = app.isReady()
    ? (getBrowserExtensionSessionForProfile(PROFILE_ID) ??
      session.fromPartition(ORCA_BROWSER_PARTITION))
    : null
  const known = knownClaudeAccounts()
  const email = known.find((k) => k.id === target)?.email
  if (!sess || !email) {
    console.log(`${LOG} skipped: ${sess ? 'account not in Orca' : 'browser session not ready'}`)
    return sess !== null
  }
  const before = await sess.cookies.get({ domain: 'claude.ai' })
  const account = await readBrowserAccount(sess)
  // The account was asked after the cookies were read: a sign-in in between makes them another login's.
  const cookies = await sess.cookies.get({ domain: 'claude.ai' })
  const steady = sessionKeyOf(before) === sessionKeyOf(cookies)
  const rejected = account !== null && 'rejected' in account
  const hasSession = !rejected && sessionKeyOf(cookies) !== null
  const browser = accountOf(account, known)
  if (superseded()) {
    return true
  }
  if (!hasSession || browser !== target) {
    if (hasSession && browser === null) {
      // A login no known account owns: saving it under a guess could lose it (Cave's .refuse).
      console.log(`${LOG} unknown_browser_account; left as is`)
      return true
    }
    // Read first: a locked safeStorage leaves the browser as it is.
    const saved = await cookieFiles.load(target)
    if (saved.kind === 'locked') {
      console.log(`${LOG} store_locked; left as is`)
      return true
    }
    if (hasSession && browser) {
      if (!steady || !(await cookieFiles.save(browser, cookies))) {
        console.log(`${LOG} could not keep the current login; left as is`)
        return true
      }
    }
    if (superseded()) {
      return true
    }
    // Until the extension follows, it is on another account: a run cut short must not read as a first launch.
    writeBound(UNBOUND)
    const restore = saved.kind === 'ok' ? (saved.cookies as Cookie[]) : []
    const failed = await writeCookies(sess, restore, modules)
    console.log(`${LOG} ${restore.length > 0 ? 'swapped' : 'first_login'} failed=${failed}`)
    if (restore.length === 0) {
      // No session kept for this account yet: claude.ai shows its login once; it is kept as soon as it is made.
      if (!(await waitForSignIn(sess, target, known, superseded))) {
        console.log(`${LOG} first sign-in not made or not kept`)
        return true
      }
    } else if (accountOf(await readBrowserAccount(sess), known) !== target) {
      console.log(`${LOG} saved session for target is no longer valid`)
      return true
    }
  } else if (steady) {
    // Already on the target (signed in by hand): its copy is kept up to date.
    await cookieFiles.save(target, cookies)
  }
  if (superseded() || readBound() === target) {
    return true
  }
  if (browser === target && hasSession && readBound() === null) {
    // First launch with this feature: the extension is left as the user set it up, never logged out unasked.
    writeBound(target)
    return true
  }
  const stuck = await bindClaudeExtension(sess, email, superseded).catch(() => 'error')
  if (superseded()) {
    return true
  }
  console.log(`${LOG} ${stuck === null ? 'extension_bound' : `extension_manual step=${stuck}`}`)
  writeBound(stuck === null ? target : UNBOUND)
  return true
}

/** Watches Claude Code's account (`~/.claude.json`, which every switch rewrites). */
export function startOrcaBrowserClaudeFollow(): void {
  if (process.platform !== 'darwin') {
    return
  }
  const claudeJson = join(homedir(), '.claude.json')
  let last: string | null = null
  let lastMtime = 0
  let busy: Promise<void> = Promise.resolve()
  // Counted when a switch is seen, not when its run starts: an older run waiting in `busy` or still
  // running stops at its next step.
  let generation = 0
  const check = (): void => {
    // A browser nobody opened yet has nothing to follow; the hub's load runs this once more.
    // With CLAUDE_CONFIG_DIR, `~/.claude.json` is not the login Claude Code runs on.
    if (
      process.env.CLAUDE_CONFIG_DIR ||
      !isCustomFeatureEnabled('claude-account-switch') ||
      !getLoadedBrowserHub()
    ) {
      return
    }
    let mtime = 0
    try {
      mtime = existsSync(claudeJson) ? statSync(claudeJson).mtimeMs : 0
    } catch {
      return
    }
    if (mtime === lastMtime && last !== null) {
      return
    }
    lastMtime = mtime
    const active = activeClaudeAccountUuid()
    if (!active || active === last) {
      return
    }
    last = active
    const run = ++generation
    busy = busy
      .then(async () => {
        if (run === generation && !(await follow(active, run, () => generation))) {
          last = null
        }
      })
      .catch((e) => console.error(`${LOG} failed`, e))
  }
  void app.whenReady().then(async () => {
    await sleep(STARTUP_DELAY_MS)
    check()
    setInterval(check, WATCH_MS).unref?.()
    whenBrowserHubLoaded(() => check())
  })
}
