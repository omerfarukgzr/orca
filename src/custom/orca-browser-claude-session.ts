import { app, BrowserWindow, session, type Cookie } from 'electron'
import { ORCA_BROWSER_PARTITION } from '../shared/browser/browser-session-partition'
import { guardedSafeStorage } from '../main/host/safe-storage-availability'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { getLoadedBrowserHub, whenBrowserHubLoaded } from '../main/browser/hub/browser-hub-loader'
import { UNBOUND } from './claude-extension-page'
import { activeClaudeAccountUuid } from './claude-account-switch'
import { getClaudeProfileRouter } from '../main/claude-accounts/profiles/routing/claude-profile-installed-router'
import { isCustomFeatureEnabled } from './features'

// Orca's browser follows Claude Code's account the way Cave makes Chrome follow it (Cave D-chrome-9):
// claude.ai cookies are kept per account and swapped in, then Claude in Chrome is logged in again.
const PROFILE_ID = 'default'
const WATCH_MS = 2_000
const STARTUP_DELAY_MS = 20_000
const LOG = '[custom:browser-claude]'

type Known = { id: string; email: string }
type BrowserAccount = { rejected: true } | { id: string | null; email: string | null } | null

let generation = 0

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

function storeDir(): string {
  const dir = join(app.getPath('userData'), 'custom-claude-browser')
  mkdirSync(dir, { recursive: true })
  return dir
}

/** Orca's saved Claude accounts, by the id Claude Code names them with (`oauthAccount.accountUuid`). */
function knownAccounts(): Known[] {
  return (getClaudeProfileRouter()?.accountHomes() ?? []).flatMap((home) => {
    try {
      const state = JSON.parse(readFileSync(join(home, '.claude.json'), 'utf8')) as {
        oauthAccount?: Record<string, unknown>
      }
      const o = state.oauthAccount
      return typeof o?.accountUuid === 'string' && typeof o.emailAddress === 'string'
        ? [{ id: o.accountUuid, email: o.emailAddress }]
        : []
    } catch {
      return []
    }
  })
}

/** Which known account the browser's login is: by id, then by e-mail (Cave's BrowserSession.resolve). */
function resolveAccount(account: BrowserAccount, known: Known[]): string | null {
  if (!account || 'rejected' in account) {
    return null
  }
  if (account.id && known.some((k) => k.id === account.id)) {
    return account.id
  }
  const email = account.email?.toLowerCase()
  return (email && known.find((k) => k.email.toLowerCase() === email)?.id) || null
}

async function saveCookies(id: string, cookies: Cookie[]): Promise<void> {
  const data = await guardedSafeStorage.encryptStringAsync(JSON.stringify(cookies))
  writeFileSync(join(storeDir(), `${id}.cookies`), data, { mode: 0o600 })
}

async function loadCookies(id: string): Promise<Cookie[] | null> {
  const path = join(storeDir(), `${id}.cookies`)
  if (!existsSync(path)) {
    return null
  }
  try {
    const { result } = await guardedSafeStorage.decryptStringAsync(readFileSync(path))
    return JSON.parse(result) as Cookie[]
  } catch {
    return null
  }
}

const boundPath = (): string => join(storeDir(), 'bound')
const readBound = (): string | null =>
  existsSync(boundPath()) ? readFileSync(boundPath(), 'utf8').trim() || null : null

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
  const old = await sess.cookies.get({ domain: 'claude.ai' })
  await Promise.all(old.map((c) => sess.cookies.remove(cookieUrl(c), c.name).catch(() => {})))
  let failed = 0
  for (const c of cookies) {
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

/** False when the browser is not up yet, so the watcher tries again. */
async function follow(target: string): Promise<boolean> {
  const modules = await browserModules()
  const { getBrowserExtensionSessionForProfile, bindClaudeExtension } = modules
  // Without extensions the profile is never attached; its cookies still live in the default partition.
  const sess = app.isReady()
    ? (getBrowserExtensionSessionForProfile(PROFILE_ID) ??
      session.fromPartition(ORCA_BROWSER_PARTITION))
    : null
  const known = knownAccounts()
  const email = known.find((k) => k.id === target)?.email
  if (!sess || !email) {
    console.log(`${LOG} skipped: ${sess ? 'account not in Orca' : 'browser session not ready'}`)
    return sess !== null
  }
  const run = ++generation
  const cookies = await sess.cookies.get({ domain: 'claude.ai' })
  const account = await readBrowserAccount(sess)
  const rejected = account !== null && 'rejected' in account
  const hasSession = !rejected && cookies.some((c) => c.name === 'sessionKey')
  const browser = resolveAccount(account, known)
  if (browser !== target) {
    if (hasSession && browser === null) {
      // A login no known account owns: saving it under a guess could lose it (Cave's .refuse).
      console.log(`${LOG} unknown_browser_account; left as is`)
      return true
    }
    if (hasSession && browser) {
      await saveCookies(browser, cookies)
    }
    // Until the extension follows, it is on another account: a run cut short must not read as a first launch.
    writeFileSync(boundPath(), UNBOUND)
    const saved = await loadCookies(target)
    const failed = await writeCookies(sess, saved ?? [], modules)
    console.log(`${LOG} ${saved ? 'swapped' : 'first_login'} failed=${failed}`)
    if (!saved) {
      // No session kept for this account yet: claude.ai shows its login once, after that every switch is silent.
      return true
    }
    const now = await readBrowserAccount(sess)
    if (resolveAccount(now, known) !== target) {
      console.log(`${LOG} saved session for target is no longer valid`)
      return true
    }
  }
  if (run !== generation || readBound() === target) {
    return true
  }
  if (browser === target && readBound() === null) {
    // First launch with this feature: the extension is left as the user set it up, never logged out unasked.
    writeFileSync(boundPath(), target)
    return true
  }
  const stuck = await bindClaudeExtension(sess, email, () => run !== generation).catch(
    () => 'error'
  )
  if (run !== generation) {
    return true
  }
  console.log(`${LOG} ${stuck === null ? 'extension_bound' : `extension_manual step=${stuck}`}`)
  if (stuck === null) {
    writeFileSync(boundPath(), target)
  } else {
    writeFileSync(boundPath(), UNBOUND)
  }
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
  const check = (): void => {
    // A browser nobody opened yet has nothing to follow; the hub's load runs this once more.
    if (!isCustomFeatureEnabled('claude-account-switch') || !getLoadedBrowserHub()) {
      return
    }
    const mtime = existsSync(claudeJson) ? statSync(claudeJson).mtimeMs : 0
    if (mtime === lastMtime && last !== null) {
      return
    }
    lastMtime = mtime
    const active = activeClaudeAccountUuid()
    if (!active || active === last) {
      return
    }
    last = active
    busy = busy
      .then(async () => {
        if (!(await follow(active))) {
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
