import type { ClaudeAccountService } from '../main/claude-accounts/service'
import { getClaudeProfileRouter } from '../main/claude-accounts/profiles/routing/claude-profile-installed-router'
import {
  credsOf,
  emailOf,
  isFresh,
  type LoginStore,
  mainStore,
  type OAuthCreds,
  profileStore,
  readBlob,
  readOAuthAccount,
  refreshCreds,
  sameTokens,
  writeCreds
} from './claude-login-store'

// Each Orca Claude account's own copy of its login, beside the main one (claude-account-switch.ts):
// which account the main login is, keeping its copy in step, and renewing the idle ones.

const LOG = '[custom:claude-accounts]'
// Idle copies are renewed only once lapsed (or nearly), so a session still on that profile renews first.
const IDLE_RENEW_MARGIN_MS = 60_000

export type HostAccount = { id: string; email: string; store: LoginStore }

export async function hostAccounts(claudeAccounts: ClaudeAccountService): Promise<HostAccount[]> {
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

/** The account the main login belongs to, as `~/.claude.json` names it. Its token is the main one's
 *  only while no switch waits for its check (`hold`): a session may have written another account's back. A
 *  token another account's copy holds is that account's, whatever `.claude.json` says. */
function activeOwner(
  accounts: HostAccount[],
  creds: OAuthCreds | null,
  copies: Map<HostAccount, OAuthCreds | null>
): HostAccount | null {
  const email = emailOf(readOAuthAccount(mainStore()))
  const owner = email ? (accounts.find((a) => a.email === email) ?? null) : null
  if (!owner || !creds) {
    return owner
  }
  const other = accounts.find(
    (a) => a !== owner && copies.get(a)?.refreshToken === creds.refreshToken
  )
  return other ?? owner
}

/** Copies the main login's current token into its account's own item (Claude Code renews only the
 *  main one; the account's copy must follow or its refresh token dies with the next rotation). */
export async function saveActiveLogin(
  accounts: HostAccount[],
  hold = false
): Promise<HostAccount | null> {
  const creds = credsOf(await readBlob(mainStore()))
  const copies = new Map<HostAccount, OAuthCreds | null>()
  for (const account of accounts) {
    copies.set(account, credsOf(await readBlob(account.store)))
  }
  const owner = activeOwner(accounts, creds, copies)
  if (!owner || !creds || hold) {
    return owner
  }
  if (!sameTokens(copies.get(owner) ?? null, creds)) {
    if (!(await writeCreds(owner.store, creds))) {
      throw new Error('Etkin hesabın girişi Keychain’e saklanamadı.')
    }
  }
  return owner
}

/** Keeps every account's own copy usable: the active one follows the main login, idle ones are
 *  renewed by Orca (nobody else runs them). Returns whether any copy changed. */
export async function renewIdleLogins(
  claudeAccounts: ClaudeAccountService,
  hold: boolean
): Promise<boolean> {
  const accounts = await hostAccounts(claudeAccounts)
  const active = await saveActiveLogin(accounts, hold).catch(() => null)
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
