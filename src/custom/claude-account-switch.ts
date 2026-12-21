import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { ClaudeAccountService } from '../main/claude-accounts/service'
import type { ClaudeAccountSelectionTarget } from '../main/claude-accounts/selection/runtime-selection'
import type { RateLimitService } from '../main/rate-limits/service/rate-limit-service'
import type { ClaudeRateLimitAccountsState } from '../shared/agent-accounts/managed-account-types'
import {
  credsOf,
  emailOf,
  fetchOwnerEmail,
  isFresh,
  isRecord,
  LoginRejectedError,
  mainStore,
  type OAuthCreds,
  readBlob,
  readOAuthAccount,
  refreshCreds,
  writeCreds,
  writeOAuthAccount
} from './claude-login-store'
import { isCustomFeatureEnabled } from './features'
import { customLog } from './event-log/custom-log'
import {
  hostAccounts,
  renewIdleLogins,
  saveActiveLogin,
  type HostAccount
} from './claude-host-logins'

// The Chrome step needs Electron, but this file is also bundled into the plain-Node daemon: the
// Electron main process plugs it in (main-process-ipc-bootstrap.ts), so no import reaches it from here.
export type ClaudeChromeFollower = {
  install: (active: () => string | null) => void
  follow: () => void
}
let chromeFollower: ClaudeChromeFollower | null = null
let activeForChrome: (() => string | null) | null = null

export function setClaudeChromeFollower(follower: ClaudeChromeFollower): void {
  chromeFollower = follower
  if (activeForChrome) {
    follower.install(activeForChrome)
  }
}

// Orca switches Claude Code's one login itself: the picked account's token goes into the main login
// (`Claude Code-credentials` + `~/.claude.json`), which every session reads, so open sessions and new
// ones move together. Each account's own copy stays in its Orca profile folder's Keychain item.
// Orca's selection stays on System default, so no session is launched into a profile folder.

const LOG = '[custom:claude-accounts]'
const HOST: ClaudeAccountSelectionTarget = { runtime: 'host', wslDistro: null }
// Claude Code renews at 5 minutes left; switching to a login closer than this renews it first.
const SWITCH_FRESH_MARGIN_MS = 10 * 60_000
const REFRESH_INTERVAL_MS = 3 * 60_000
const STARTUP_DELAY_MS = 15_000
// Claude Code caches its Keychain read for 30 s: a session may write the old account back just after.
const VERIFY_DELAY_MS = 35_000

type Select = (
  accountId: string | null,
  target?: ClaudeAccountSelectionTarget
) => Promise<ClaudeRateLimitAccountsState>

let queue: Promise<unknown> = Promise.resolve()
/** Switches and renewals take turns: both read and rotate the same Keychain items. */
function serialized<T>(work: () => Promise<T>): Promise<T> {
  const next = queue.then(work, work)
  queue = next.catch(() => {})
  return next
}

// A dev Orca shares this Mac's real Claude login with the installed one: it only switches or renews
// when its launch asks for it, so a dev copy left running cannot rotate the real tokens.
const devWithoutOptIn = (): boolean =>
  Boolean(process.env.ORCA_DEV_USER_DATA_PATH) && process.env.ORCA_DEV_CLAUDE_ACCOUNTS !== '1'

function enabled(): boolean {
  return (
    process.platform === 'darwin' &&
    !process.env.CLAUDE_CONFIG_DIR &&
    !devWithoutOptIn() &&
    isCustomFeatureEnabled('claude-account-switch')
  )
}

/** The account Claude Code runs on, as `~/.claude.json` names it. */
export function activeClaudeAccountUuid(): string | null {
  const path = join(homedir(), '.claude.json')
  if (!existsSync(path)) {
    return null
  }
  try {
    const state: unknown = JSON.parse(readFileSync(path, 'utf8'))
    const oauth = isRecord(state) ? state.oauthAccount : null
    return isRecord(oauth) && typeof oauth.accountUuid === 'string' ? oauth.accountUuid : null
  } catch {
    return null
  }
}

/** The last switch, until its check has run. */
type SwitchCheck = { seq: number; target: HostAccount; written: OAuthCreds }
let pendingCheck: SwitchCheck | null = null
let checkTimer: ReturnType<typeof setTimeout> | null = null
let switchSeq = 0

/** Runs the last switch's check now (a newer switch must not start on an unchecked login). False when
 *  the main login's owner could not be told (offline): then nobody's copy may take it. */
async function settlePendingCheck(claudeAccounts: ClaudeAccountService): Promise<boolean> {
  const check = pendingCheck
  if (checkTimer) {
    clearTimeout(checkTimer)
    checkTimer = null
  }
  if (!check) {
    return true
  }
  pendingCheck = null
  return verifySwitch(claudeAccounts, check)
}

async function switchTo(
  claudeAccounts: ClaudeAccountService,
  rateLimits: RateLimitService,
  select: Select,
  accountId: string
): Promise<ClaudeRateLimitAccountsState> {
  const accounts = await hostAccounts(claudeAccounts)
  const target = accounts.find((a) => a.id === accountId)
  if (!target) {
    throw new Error('Bu hesap Orca’da bulunamadı.')
  }
  const previousChecked = await settlePendingCheck(claudeAccounts)
  const main = mainStore()
  const targetOAuth = readOAuthAccount(target.store)
  let creds = credsOf(await readBlob(target.store))
  if (!creds || !targetOAuth) {
    throw new Error('Bu hesabın girişi yok. Hesap menüsünden yeniden oturum açın.')
  }
  const activeEmail = emailOf(readOAuthAccount(main))
  const activeCreds = credsOf(await readBlob(main))
  // Overwriting a login Orca has no copy of would lose it from this Mac.
  if (activeCreds && activeEmail !== target.email && previousChecked) {
    const owner = await saveActiveLogin(accounts, pendingCheck !== null)
    if (!owner) {
      throw new Error(
        `Şu anki Claude girişi (${activeEmail ?? 'bilinmeyen hesap'}) Orca’da kayıtlı değil; önce o hesabı Orca’ya ekleyin.`
      )
    }
  }
  if (activeEmail === target.email && activeCreds) {
    // Already on it: the main login is the live copy, keep it.
    creds = activeCreds
  } else if (!isFresh(creds, SWITCH_FRESH_MARGIN_MS)) {
    try {
      creds = await refreshCreds(creds)
      await writeCreds(target.store, creds)
    } catch (error) {
      if (error instanceof LoginRejectedError) {
        throw new Error('Bu hesabın girişi geçersiz. Hesap menüsünden yeniden oturum açın.')
      }
      // Offline: the old token goes in; Claude Code renews it when it next runs.
      console.warn(`${LOG} renewal before switch failed:`, (error as Error).message)
    }
  }
  if (!(await writeCreds(main, creds))) {
    throw new Error('Claude girişi Keychain’e yazılamadı.')
  }
  if (!writeOAuthAccount(main, targetOAuth)) {
    // The Keychain on one account and `.claude.json` on another would file the next token under the
    // wrong account: the switch is undone instead.
    if (activeCreds) {
      await writeCreds(main, activeCreds)
    }
    throw new Error('~/.claude.json yazılamadı; hesap değiştirilmedi.')
  }
  console.log(`${LOG} switched Claude Code to account ${accountId}`)
  if (claudeAccounts.listAccounts().activeAccountId !== null) {
    await select(null, HOST)
  }
  const check: SwitchCheck = { seq: ++switchSeq, target, written: creds }
  pendingCheck = check
  checkTimer = setTimeout(() => {
    checkTimer = null
    void serialized(async () => {
      if (pendingCheck?.seq === check.seq) {
        pendingCheck = null
        await verifySwitch(claudeAccounts, check)
      }
    })
  }, VERIFY_DELAY_MS)
  checkTimer.unref?.()
  void rateLimits.refreshForClaudeAccountChange(undefined, HOST).catch(() => {})
  void rateLimits.fetchInactiveClaudeAccountsOnOpen(false, true).catch(() => {})
  return claudeAccounts.listAccounts()
}

/** A session's cached read may have put the old account's renewed token back over the switch. Only
 *  the latest switch is checked, and `.claude.json` is set only once the Keychain is known to be the
 *  target's. True when the main login is the target's. */
async function verifySwitch(
  claudeAccounts: ClaudeAccountService,
  { seq, target, written }: SwitchCheck
): Promise<boolean> {
  if (seq !== switchSeq) {
    return false
  }
  const main = mainStore()
  const live = credsOf(await readBlob(main))
  if (!live) {
    return false
  }
  let owner =
    live.refreshToken === written.refreshToken ? target.email : await fetchOwnerEmail(live)
  if (owner && owner !== target.email) {
    const accounts = await hostAccounts(claudeAccounts)
    const ownerAccount = accounts.find((a) => a.email === owner)
    if (ownerAccount) {
      await writeCreds(ownerAccount.store, live)
    }
    await writeCreds(main, credsOf(await readBlob(target.store)) ?? written)
    console.log(`${LOG} a session wrote ${owner} back after the switch; switched again`)
    owner = target.email
  }
  if (owner !== target.email) {
    console.warn(`${LOG} could not tell whose login the main one is; left as is`)
    return false
  }
  const oauth = readOAuthAccount(target.store)
  if (oauth && emailOf(readOAuthAccount(main)) !== target.email) {
    writeOAuthAccount(main, oauth)
  }
  return true
}

let timer: ReturnType<typeof setInterval> | null = null

export function installClaudeAccountSwitch(
  claudeAccounts: ClaudeAccountService,
  rateLimits: RateLimitService
): void {
  if (process.platform !== 'darwin') {
    return
  }
  activeForChrome = activeClaudeAccountUuid
  chromeFollower?.install(activeClaudeAccountUuid)
  const selectForTarget: Select = claudeAccounts.selectAccountForTarget.bind(claudeAccounts)
  const selectHost = claudeAccounts.selectAccount.bind(claudeAccounts)
  const ours = (accountId: string | null, target?: ClaudeAccountSelectionTarget): boolean =>
    accountId !== null && (!target || target.runtime === 'host') && enabled()
  const switchLogged = (accountId: string) => {
    customLog('claude-account-switch', 'switch account', { accountId })
    const switched = serialized(() =>
      switchTo(claudeAccounts, rateLimits, selectForTarget, accountId)
    )
    // Chrome follows in the background; Claude Code's switch never waits for it.
    void switched.then(
      () => chromeFollower?.follow(),
      () => {}
    )
    return switched
  }
  claudeAccounts.selectAccountForTarget = (accountId, target) =>
    ours(accountId, target) ? switchLogged(accountId!) : selectForTarget(accountId, target)
  claudeAccounts.selectAccount = (accountId) =>
    ours(accountId) ? switchLogged(accountId!) : selectHost(accountId)

  const tick = (): void => {
    if (!enabled()) {
      return
    }
    void serialized(() => renewIdleLogins(claudeAccounts, pendingCheck !== null))
      .then((changed) => {
        if (changed) {
          void rateLimits.fetchInactiveClaudeAccountsOnOpen(false, true).catch(() => {})
        }
      })
      .catch((error: unknown) => console.warn(`${LOG} renewal pass failed:`, error))
  }
  setTimeout(tick, STARTUP_DELAY_MS).unref?.()
  timer ??= setInterval(tick, REFRESH_INTERVAL_MS)
  timer.unref?.()
}
