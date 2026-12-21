import { app } from 'electron'
import { customLog } from '../event-log/custom-log'
import { UNBOUND } from '../claude-extension-page'
import { isCustomFeatureEnabled } from '../features'
import {
  knownClaudeAccounts,
  loadChromeCookies,
  readBoundAccount,
  readPendingAccount,
  saveChromeCookies,
  writeBoundAccount,
  writePendingAccount
} from './chrome-cookie-store'
import {
  askExtension,
  closeExtensionLink,
  ensureExtensionLink,
  isExtensionLinkOpen,
  onExtensionHello,
  waitForExtension,
  type ExtReply
} from './chrome-ext-link'
import { chromeConsentOpen, pressChromeLoginButtons } from './chrome-extension-login'
import { registerClaudeChromeNote, setClaudeChromeNote } from './chrome-note'
import {
  chromeFailureText,
  chromeWaitingText,
  keepsPending,
  planSwitch,
  resolveAccount,
  type ChromeStep,
  type KnownAccount
} from './chrome-switch-plan'

// After Orca switches Claude Code's login, real Chrome follows it as Cave made it do (D-chrome-9):
// claude.ai's cookies are swapped through the Cave extension, then Claude in Chrome is logged in again.
// Runs in the background, one run at a time; a newer switch makes the older run stop at its next step.
// Cookie values and page text are never logged.

const LOG = 'claude-account-switch'
const CONNECT_WAIT_MS = 35_000
const SIGN_IN_TIMEOUT_MS = 300_000
const SETTING_POLL_MS = 5_000
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

let generation = 0
let chain: Promise<void> = Promise.resolve()
let queued = 0
let activeAccount: () => string | null = () => null

// Only an installed Orca: a dev copy must never take the extension's port or touch the real Chrome session.
function enabled(): boolean {
  return (
    process.platform === 'darwin' &&
    app.isPackaged &&
    !process.env.CLAUDE_CONFIG_DIR &&
    !process.env.ORCA_DEV_USER_DATA_PATH &&
    isCustomFeatureEnabled('claude-chrome-follow')
  )
}

class Stop extends Error {
  constructor(readonly step: ChromeStep | 'superseded') {
    super(step)
  }
}

/** Ends an older run before it touches Chrome or the saved cookies again. */
function stillCurrent(run: number): void {
  if (run !== generation) {
    throw new Stop('superseded')
  }
}

const browserOf = (reply: ExtReply, known: KnownAccount[]): string | null =>
  resolveAccount(reply.account as { id?: string; email?: string } | null, known)

/** Saves the login Chrome is on now, so an account signed in once always has a copy here. */
async function keepLogin(read: ExtReply, known: KnownAccount[]): Promise<void> {
  const owner = read.hasSession === true ? browserOf(read, known) : null
  if (owner && Array.isArray(read.cookies) && read.cookies.length > 0) {
    const ok = await saveChromeCookies(owner, read.cookies)
    customLog(LOG, 'chrome login kept', { account: owner, ok })
  }
}

async function waitForSession(
  target: string,
  email: string,
  known: KnownAccount[],
  loginAlreadyOpen: boolean,
  run: number
): Promise<void> {
  const deadline = Date.now() + SIGN_IN_TIMEOUT_MS
  let asked = false
  while (Date.now() < deadline) {
    const read = await askExtension({ cmd: 'claude_session_read' })
    stillCurrent(run)
    if (read?.hasSession === true && browserOf(read, known) === target) {
      await keepLogin(read, known)
      return
    }
    if (!asked) {
      asked = true
      if (!loginAlreadyOpen) {
        await askExtension({ cmd: 'claude_login_open' })
        stillCurrent(run)
      }
      customLog(LOG, 'chrome sign-in asked', { target })
      setClaudeChromeNote({ state: 'waiting', text: chromeWaitingText(email) })
    }
    await sleep(3000)
    stillCurrent(run)
  }
  throw new Stop('sign_in_timeout')
}

async function swapSession(target: string, email: string, known: KnownAccount[], run: number) {
  const current = await askExtension({ cmd: 'claude_session_read' })
  stillCurrent(run)
  if (current?.ok !== true) {
    throw new Stop('no_extension')
  }
  const hasSession = current.hasSession === true
  const plan = planSwitch(hasSession, browserOf(current, known), target)
  customLog(LOG, 'chrome plan', { target, plan: plan.kind, hasSession })
  if (plan.kind === 'keep') {
    return 'keep' as const
  }
  if (plan.kind === 'refuse') {
    throw new Stop('unknown_browser_account')
  }
  if (plan.saveAs) {
    // A reply without a cookie list would save an empty session over the account's real one.
    if (!Array.isArray(current.cookies) || current.cookies.length === 0) {
      throw new Stop('save_failed')
    }
    const ok = await saveChromeCookies(plan.saveAs, current.cookies)
    stillCurrent(run)
    if (!ok) {
      throw new Stop('save_failed')
    }
  }
  // From here the extension is on another account than claude.ai: a run cut short must not read as a first run.
  writeBoundAccount(UNBOUND)
  const saved = await loadChromeCookies(target)
  stillCurrent(run)
  const written = await askExtension({ cmd: 'claude_session_write', cookies: saved ?? [] }, 30_000)
  stillCurrent(run)
  if (written?.ok !== true) {
    customLog(LOG, 'chrome write failed', { reply: written ? 'refused' : 'no_reply' })
    throw new Stop('write_failed')
  }
  customLog(LOG, saved ? 'chrome swapped' : 'chrome first login', {
    target,
    failed: typeof written.failed === 'number' ? written.failed : 0
  })
  await waitForSession(target, email, known, saved === null, run)
  return 'swapped' as const
}

async function bindExtension(target: string, email: string, run: number): Promise<void> {
  setClaudeChromeNote(null)
  const stuck = await pressChromeLoginButtons(email, () => run !== generation).catch(() => 'error')
  stillCurrent(run)
  customLog(LOG, stuck === null ? 'chrome extension bound' : 'chrome extension manual', {
    target,
    step: stuck
  })
  if (stuck === null) {
    writeBoundAccount(target)
    return
  }
  writeBoundAccount(UNBOUND)
  if (stuck === 'automation_denied' || stuck === 'no_javascript' || stuck === 'not_running') {
    throw new Stop(stuck)
  }
  const consentOpen = await chromeConsentOpen()
  stillCurrent(run)
  if (consentOpen) {
    throw new Stop('consent_open')
  }
  await askExtension({ cmd: 'claude_extension_open' })
  throw new Stop('extension_manual')
}

async function follow(target: string, run: number): Promise<void> {
  const known = knownClaudeAccounts()
  const email = known.find((k) => k.id === target)?.email
  if (!email) {
    customLog(LOG, 'chrome skipped', { target, reason: 'account_not_in_orca' })
    return
  }
  writePendingAccount(target)
  let pending = false
  try {
    setClaudeChromeNote(null)
    const listen = await ensureExtensionLink()
    stillCurrent(run)
    if (listen !== 'listening') {
      throw new Stop(listen === 'port_busy' ? 'port_busy' : 'no_extension')
    }
    const connected = await waitForExtension(CONNECT_WAIT_MS, () => run !== generation)
    stillCurrent(run)
    if (!connected) {
      throw new Stop('no_extension')
    }
    const swap = await swapSession(target, email, known, run)
    const bound = readBoundAccount()
    if (bound === target) {
      return
    }
    if (swap === 'keep' && bound === null) {
      // First run of this feature: Claude in Chrome is left as the user set it up, never logged out unasked.
      writeBoundAccount(target)
      return
    }
    await bindExtension(target, email, run)
  } catch (error) {
    const step = error instanceof Stop ? error.step : 'failed'
    if (step === 'superseded' || run !== generation) {
      return
    }
    pending = keepsPending(step)
    customLog(LOG, 'chrome failed', { target, step, pending })
    setClaudeChromeNote({ state: 'failed', text: chromeFailureText(step, email) })
  } finally {
    if (run === generation && !pending) {
      writePendingAccount(null)
    }
  }
}

/** Runs take turns, so an older run can never write cookies between a newer run's read and write. */
function start(target: string, reason: string): void {
  const run = ++generation
  customLog(LOG, 'chrome follow', { target, reason, run })
  queued++
  chain = chain
    .then(() => (run === generation ? follow(target, run) : undefined))
    .catch((error: unknown) => customLog(LOG, 'chrome crashed', { message: String(error) }))
    .finally(() => {
      queued--
    })
}

/** Called after every switch Orca makes; Claude Code's switch never waits for it. */
export function followClaudeChrome(): void {
  if (!enabled()) {
    return
  }
  const target = activeAccount()
  if (!target) {
    customLog(LOG, 'chrome skipped', { reason: 'no_active_account' })
    return
  }
  start(target, 'switch')
}

/** The port is open only while the feature is on: turning it (or "Hepsini kapat") off closes it. */
function followSetting(): void {
  if (enabled()) {
    void ensureExtensionLink()
  } else if (isExtensionLinkOpen()) {
    generation++
    setClaudeChromeNote(null)
    customLog(LOG, 'chrome follow turned off')
    closeExtensionLink()
  }
}

/** Listens for the extension at launch; a switch left pending is taken up when it says hello. */
export function installClaudeChromeFollow(active: () => string | null): void {
  activeAccount = active
  registerClaudeChromeNote()
  followSetting()
  setInterval(followSetting, SETTING_POLL_MS).unref?.()
  onExtensionHello(() => {
    if (queued > 0 || !enabled()) {
      return
    }
    const pending = readPendingAccount()
    if (!pending) {
      chain = chain
        .then(async () => {
          const read = await askExtension({ cmd: 'claude_session_read' })
          if (read?.ok === true) {
            await keepLogin(read, knownClaudeAccounts())
          }
        })
        .catch((error: unknown) => customLog(LOG, 'chrome crashed', { message: String(error) }))
      return
    }
    if (pending !== activeAccount()) {
      writePendingAccount(null)
      return
    }
    start(pending, 'resume')
  })
}
