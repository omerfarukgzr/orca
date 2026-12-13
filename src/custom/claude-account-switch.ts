import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { ClaudeAccountService } from '../main/claude-accounts/service'
import type { ClaudeAccountSelectionTarget } from '../main/claude-accounts/selection/runtime-selection'
import { getClaudeProfileRouter } from '../main/claude-accounts/profiles/routing/claude-profile-installed-router'
import type { RateLimitService } from '../main/rate-limits/service/rate-limit-service'
import type { ClaudeRateLimitAccountsState } from '../shared/agent-accounts/managed-account-types'
import {
  credsOf,
  emailOf,
  fetchOwnerEmail,
  isFresh,
  isRecord,
  LoginRejectedError,
  type LoginStore,
  mainStore,
  type OAuthCreds,
  profileStore,
  readBlob,
  readOAuthAccount,
  refreshCreds,
  sameTokens,
  writeCreds,
  writeOAuthAccount
} from './claude-login-store'
import { isCustomFeatureEnabled } from './features'
import { customLog } from './event-log/custom-log'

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
// Idle copies are renewed only once lapsed (or nearly), so a session still on that profile renews first.
const IDLE_RENEW_MARGIN_MS = 60_000
const REFRESH_INTERVAL_MS = 3 * 60_000
const STARTUP_DELAY_MS = 15_000
// Claude Code caches its Keychain read for 30 s: a session may write the old account back just after.
const VERIFY_DELAY_MS = 35_000

type Select = (
  accountId: string | null,
  target?: ClaudeAccountSelectionTarget
) => Promise<ClaudeRateLimitAccountsState>

type HostAccount = { id: string; email: string; store: LoginStore }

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

async function hostAccounts(claudeAccounts: ClaudeAccountService): Promise<HostAccount[]> {
  const router = getClaudeProfileRouter()
  if (!router) {
    return []
  }
  const out: HostAccount[] = []
  for (const account of claudeAccounts.listAccounts().accounts) {
    if (account.managedAuthRuntime === 'wsl' || !account.email) {
      continue
    }
    out.push({
      id: account.id,
      email: account.email.trim().toLowerCase(),
      store: await profileStore(router.accountHome(account.id))
    })
  }
  return out
}

/** Copies the main login's current token into its account's own item (Claude Code renews only the
 *  main one; the account's copy must follow or its refresh token dies with the next rotation). */
async function saveActiveLogin(accounts: HostAccount[]): Promise<HostAccount | null> {
  const main = mainStore()
  const email = emailOf(readOAuthAccount(main))
  const creds = credsOf(await readBlob(main))
  const owner = email ? (accounts.find((a) => a.email === email) ?? null) : null
  if (!owner || !creds) {
    return owner
  }
  if (!sameTokens(credsOf(await readBlob(owner.store)), creds)) {
    if (!(await writeCreds(owner.store, creds))) {
      throw new Error('Etkin hesabın girişi Keychain’e saklanamadı.')
    }
  }
  return owner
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
  const main = mainStore()
  const targetOAuth = readOAuthAccount(target.store)
  let creds = credsOf(await readBlob(target.store))
  if (!creds || !targetOAuth) {
    throw new Error('Bu hesabın girişi yok. Hesap menüsünden yeniden oturum açın.')
  }
  const activeEmail = emailOf(readOAuthAccount(main))
  const activeCreds = credsOf(await readBlob(main))
  // Overwriting a login Orca has no copy of would lose it from this Mac.
  if (activeCreds && activeEmail !== target.email) {
    const owner = await saveActiveLogin(accounts)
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
    console.warn(`${LOG} could not write ~/.claude.json; will retry on verify`)
  }
  console.log(`${LOG} switched Claude Code to account ${accountId}`)
  if (claudeAccounts.listAccounts().activeAccountId !== null) {
    await select(null, HOST)
  }
  setTimeout(
    () => void serialized(() => verifySwitch(claudeAccounts, target, creds)),
    VERIFY_DELAY_MS
  ).unref?.()
  void rateLimits.refreshForClaudeAccountChange(undefined, HOST).catch(() => {})
  void rateLimits.fetchInactiveClaudeAccountsOnOpen(false, true).catch(() => {})
  return claudeAccounts.listAccounts()
}

/** A session's cached read may have put the old account's renewed token back over the switch. */
async function verifySwitch(
  claudeAccounts: ClaudeAccountService,
  target: HostAccount,
  written: OAuthCreds
): Promise<void> {
  const main = mainStore()
  const live = credsOf(await readBlob(main))
  if (live && live.refreshToken !== written.refreshToken) {
    const owner = await fetchOwnerEmail(live)
    if (owner && owner !== target.email) {
      const accounts = await hostAccounts(claudeAccounts)
      const ownerAccount = accounts.find((a) => a.email === owner)
      if (ownerAccount) {
        await writeCreds(ownerAccount.store, live)
      }
      await writeCreds(main, credsOf(await readBlob(target.store)) ?? written)
      console.log(`${LOG} a session wrote ${owner} back after the switch; switched again`)
    }
  }
  const oauth = readOAuthAccount(target.store)
  if (oauth && emailOf(readOAuthAccount(main)) !== target.email) {
    writeOAuthAccount(main, oauth)
  }
}

/** Keeps every account's own copy usable: the active one follows the main login, idle ones are
 *  renewed by Orca (nobody else runs them). Returns whether any copy changed. */
async function renewIdleLogins(claudeAccounts: ClaudeAccountService): Promise<boolean> {
  const accounts = await hostAccounts(claudeAccounts)
  const active = await saveActiveLogin(accounts).catch(() => null)
  const activeRefresh = credsOf(await readBlob(mainStore()))?.refreshToken
  let changed = false
  for (const account of accounts) {
    if (account === active) {
      continue
    }
    const creds = credsOf(await readBlob(account.store))
    // Never renew a copy of the main login: rotating it would sign out every session.
    if (!creds || creds.refreshToken === activeRefresh || isFresh(creds, IDLE_RENEW_MARGIN_MS)) {
      continue
    }
    if (
      typeof creds.refreshTokenExpiresAt === 'number' &&
      creds.refreshTokenExpiresAt <= Date.now()
    ) {
      continue
    }
    try {
      const next = await refreshCreds(creds)
      // A session on this profile may have renewed it meanwhile; theirs wins.
      if (sameTokens(credsOf(await readBlob(account.store)), creds)) {
        await writeCreds(account.store, next)
        changed = true
        console.log(`${LOG} renewed idle login of ${account.id}`)
      }
    } catch (error) {
      console.warn(`${LOG} could not renew ${account.id}:`, (error as Error).message)
    }
  }
  return changed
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
    void serialized(() => renewIdleLogins(claudeAccounts))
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
