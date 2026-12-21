import { UNBOUND } from '../claude-extension-page'
import type { ExtReply } from './chrome-ext-link'
import type { ChromeFollow, ChromeFollowDeps } from './chrome-follow-types'
import {
  chromeFailureText,
  chromeWaitingText,
  claudeCookiesOnly,
  keepsPending,
  needsBridge,
  planSwitch,
  resolveAccount,
  type ChromeStep,
  type KnownAccount
} from './chrome-switch-plan'

// After Orca switches Claude Code's login, real Chrome follows it (Cave's D-chrome-9): claude.ai's
// cookies are swapped through Orca's Chrome bridge extension, then Claude in Chrome is logged in again.
// Runs in the background, one run at a time; a newer switch makes the older run stop at its next step.
// Cookie values and page text are never logged. Every side effect goes through `ChromeFollowDeps`,
// so the whole flow runs in tests with a fake bridge, a fake cookie store and a fake AppleScript.

export type { ChromeFollow, ChromeFollowDeps, SavedLogin } from './chrome-follow-types'

const CONNECT_WAIT_MS = 35_000
const SIGN_IN_TIMEOUT_MS = 300_000
const POLL_MS = 3_000
/** Reads of a restored login before Chrome is asked to sign in: one slow answer is no verdict. */
const RESTORE_GRACE_READS = 3

class Stop extends Error {
  constructor(readonly step: ChromeStep | 'superseded') {
    super(step)
  }
}

export function createChromeFollow(deps: ChromeFollowDeps): ChromeFollow {
  const { link, store, log } = deps
  let generation = 0
  let chain: Promise<void> = Promise.resolve()
  let queued = 0
  /** A hello that came while a run was going: taken up once the runs are done. */
  let helloWhileBusy = false

  /** Ends an older run before it touches Chrome or the saved cookies again. */
  const stillCurrent = (run: number): void => {
    if (run !== generation) {
      throw new Stop('superseded')
    }
  }

  const browserOf = (reply: ExtReply, known: KnownAccount[]): string | null =>
    resolveAccount(reply.account as { id?: string; email?: string } | null, known)

  /** Saves the login Chrome is on now, so an account signed in once always has a copy here. */
  async function keepLogin(read: ExtReply, known: KnownAccount[]): Promise<void> {
    const owner = read.hasSession === true ? browserOf(read, known) : null
    const cookies = claudeCookiesOnly(read.cookies)
    if (owner && cookies.length > 0) {
      const ok = await store.save(owner, cookies)
      log('chrome login kept', { account: owner, ok })
    }
  }

  /** The bridge went away mid-run: it gets the connect wait to come back, else the switch waits for its hello. */
  async function stillConnected(run: number): Promise<void> {
    if (link.connected()) {
      return
    }
    const back = await link.waitFor(CONNECT_WAIT_MS, () => run !== generation)
    stillCurrent(run)
    if (!back) {
      throw new Stop('no_extension')
    }
  }

  async function waitForSession(
    target: string,
    email: string,
    known: KnownAccount[],
    loginAlreadyOpen: boolean,
    run: number
  ): Promise<void> {
    const deadline = deps.now() + SIGN_IN_TIMEOUT_MS
    let asked = false
    // A restored login gets a few reads before Chrome is asked to sign in; an empty Chrome is asked at once.
    let misses = 0
    while (deps.now() < deadline) {
      const read = await link.ask({ cmd: 'claude_session_read' })
      stillCurrent(run)
      if (read?.ok !== true) {
        // No answer is no verdict: a dropped bridge ends the run (kept pending), a slow one is asked again.
        await stillConnected(run)
        await deps.sleep(POLL_MS)
        stillCurrent(run)
        continue
      }
      if (read.hasSession === true && browserOf(read, known) === target) {
        await keepLogin(read, known)
        return
      }
      misses++
      if (!asked && (loginAlreadyOpen || misses >= RESTORE_GRACE_READS)) {
        asked = true
        if (!loginAlreadyOpen) {
          await link.ask({ cmd: 'claude_login_open' })
          stillCurrent(run)
        }
        log('chrome sign-in asked', { target })
        deps.note({ state: 'waiting', text: chromeWaitingText(email) })
      }
      await deps.sleep(POLL_MS)
      stillCurrent(run)
    }
    throw new Stop('sign_in_timeout')
  }

  async function swapSession(target: string, email: string, known: KnownAccount[], run: number) {
    const current = await link.ask({ cmd: 'claude_session_read' })
    stillCurrent(run)
    if (current?.ok !== true) {
      throw new Stop('no_extension')
    }
    const hasSession = current.hasSession === true
    const plan = planSwitch(hasSession, browserOf(current, known), target)
    log('chrome plan', { target, plan: plan.kind, hasSession })
    if (plan.kind === 'keep') {
      // Signed in by hand after a timed-out switch: keep that login as the account's copy now.
      await keepLogin(current, known)
      return 'keep' as const
    }
    if (plan.kind === 'refuse') {
      throw new Stop('unknown_browser_account')
    }
    // The target's copy is read before anything changes: a locked store must leave Chrome as it is,
    // not empty it and ask for a sign-in it could not keep.
    const loaded = await store.load(target)
    stillCurrent(run)
    if (loaded.kind === 'locked') {
      throw new Stop('store_locked')
    }
    if (plan.saveAs) {
      // A reply without a cookie list would save an empty session over the account's real one.
      const cookies = claudeCookiesOnly(current.cookies)
      if (cookies.length === 0) {
        throw new Stop('save_failed')
      }
      const ok = await store.save(plan.saveAs, cookies)
      stillCurrent(run)
      if (!ok) {
        throw new Stop('save_failed')
      }
    }
    // From here the extension is on another account than claude.ai: a run cut short must not read as a first run.
    store.writeBound(UNBOUND)
    const saved = loaded.kind === 'ok' ? claudeCookiesOnly(loaded.cookies) : []
    const written = await link.ask({ cmd: 'claude_session_write', cookies: saved }, 30_000)
    stillCurrent(run)
    if (written?.ok !== true) {
      log('chrome write failed', { reply: written ? 'refused' : 'no_reply' })
      throw new Stop('write_failed')
    }
    log(saved.length > 0 ? 'chrome swapped' : 'chrome first login', {
      target,
      failed: typeof written.failed === 'number' ? written.failed : 0
    })
    // An empty write makes the bridge open claude.ai's login page itself.
    await waitForSession(target, email, known, saved.length === 0, run)
    return 'swapped' as const
  }

  async function bindExtension(target: string, email: string, run: number): Promise<void> {
    deps.note(null)
    const stuck = await deps.login.press(email, () => run !== generation).catch(() => 'error')
    stillCurrent(run)
    log(stuck === null ? 'chrome extension bound' : 'chrome extension manual', {
      target,
      step: stuck
    })
    if (stuck === null) {
      store.writeBound(target)
      return
    }
    store.writeBound(UNBOUND)
    if (stuck === 'automation_denied' || stuck === 'no_javascript' || stuck === 'not_running') {
      throw new Stop(stuck)
    }
    const consentOpen = await deps.login.consentOpen()
    stillCurrent(run)
    if (consentOpen) {
      throw new Stop('consent_open')
    }
    await link.ask({ cmd: 'claude_extension_open' })
    throw new Stop('extension_manual')
  }

  async function follow(target: string, run: number): Promise<void> {
    const known = deps.known()
    const email = known.find((k) => k.id === target)?.email
    if (!email) {
      log('chrome skipped', { target, reason: 'account_not_in_orca' })
      return
    }
    store.writePending(target)
    let pending = false
    try {
      deps.note(null)
      const listen = await link.ensure()
      stillCurrent(run)
      if (listen !== 'listening') {
        throw new Stop(listen === 'port_busy' ? 'port_busy' : 'no_extension')
      }
      const connected = await link.waitFor(CONNECT_WAIT_MS, () => run !== generation)
      stillCurrent(run)
      if (!connected) {
        throw new Stop('no_extension')
      }
      const swap = await swapSession(target, email, known, run)
      const bound = store.readBound()
      if (bound === target) {
        return
      }
      if (swap === 'keep' && bound === null) {
        // First run of this feature: Claude in Chrome is left as the user set it up, never logged out unasked.
        store.writeBound(target)
        return
      }
      await bindExtension(target, email, run)
    } catch (error) {
      const step = error instanceof Stop ? error.step : 'failed'
      if (step === 'superseded' || run !== generation) {
        return
      }
      pending = keepsPending(step)
      log('chrome failed', { target, step, pending })
      deps.note({
        state: 'failed',
        text: chromeFailureText(step, email),
        ...(needsBridge(step) ? { action: 'install_bridge' as const } : {})
      })
    } finally {
      if (run === generation && !pending) {
        store.writePending(null)
      }
    }
  }

  /** Runs take turns, so an older run can never write cookies between a newer run's read and write. */
  function start(target: string, reason: string): void {
    const run = ++generation
    log('chrome follow', { target, reason, run })
    queued++
    chain = chain
      .then(() => (run === generation ? follow(target, run) : undefined))
      .catch((error: unknown) => log('chrome crashed', { message: String(error) }))
      .finally(() => {
        queued--
        if (queued === 0 && helloWhileBusy) {
          helloWhileBusy = false
          api.hello()
        }
      })
  }

  const api: ChromeFollow = {
    follow() {
      if (!deps.enabled()) {
        return
      }
      const target = deps.activeAccount()
      if (!target) {
        log('chrome skipped', { reason: 'no_active_account' })
        return
      }
      start(target, 'switch')
    },
    hello() {
      if (!deps.enabled()) {
        return
      }
      if (queued > 0) {
        helloWhileBusy = true
        return
      }
      const pending = store.readPending()
      if (!pending) {
        chain = chain
          .then(async () => {
            const read = await link.ask({ cmd: 'claude_session_read' })
            if (read?.ok === true) {
              await keepLogin(read, deps.known())
            }
          })
          .catch((error: unknown) => log('chrome crashed', { message: String(error) }))
        return
      }
      if (pending !== deps.activeAccount()) {
        store.writePending(null)
        return
      }
      start(pending, 'resume')
    },
    followSetting() {
      if (deps.enabled()) {
        void link.ensure()
      } else if (link.isOpen()) {
        generation++
        deps.note(null)
        log('chrome follow turned off')
        link.close()
      }
    },
    idle: async () => {
      // A run may queue another (hello during a run): wait until the chain stops growing.
      let seen: Promise<void> | null = null
      while (seen !== chain) {
        seen = chain
        await seen
      }
    }
  }
  return api
}
