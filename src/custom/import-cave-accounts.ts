import { runProcess } from '@orca/process-host'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { realpath } from 'node:fs/promises'
import { homedir, userInfo } from 'node:os'
import { join } from 'node:path'
import type { ClaudeAccountService } from '../main/claude-accounts/service'
import { claudeKeychainService } from '../main/claude-accounts/runtime-auth/keychain'
import { getClaudeProfileRouter } from '../main/claude-accounts/profiles/routing/claude-profile-installed-router'
import { readKeychainPassword } from '../main/macos-keychain/generic-password'
import { isCustomFeatureEnabled } from './features'

const CAVE_KEYCHAIN_SERVICE = 'Cave Claude hesabı'
const KEYCHAIN_USER_RE = /^[a-zA-Z0-9._-]+$/
const INTERACTIVE_LIMIT = 4000

type CaveAccountEntry = {
  id: string
  email?: string
  name?: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function isCaveAccountEntry(item: unknown): item is CaveAccountEntry {
  return isRecord(item) && typeof item.id === 'string'
}

export function decodeKeychainText(raw: string): string {
  const trimmed = raw.trim()
  if (trimmed.length >= 2 && trimmed.length % 2 === 0 && /^[0-9a-fA-F]+$/.test(trimmed)) {
    const decoded = Buffer.from(trimmed, 'hex').toString('utf8')
    if (decoded.trimStart().startsWith('{')) {
      return decoded
    }
  }
  return trimmed
}

export function parseCaveSavedBlob(
  raw: string
): { claudeAiOauth: Record<string, unknown>; oauthAccount: Record<string, unknown> } | null {
  try {
    const parsed: unknown = JSON.parse(decodeKeychainText(raw))
    if (!isRecord(parsed)) {
      return null
    }
    const creds = parsed.claudeAiOauth
    const oauth = parsed.oauthAccount
    return isRecord(creds) && isRecord(oauth) ? { claudeAiOauth: creds, oauthAccount: oauth } : null
  } catch {
    return null
  }
}

function getKeychainAccountUser(): string {
  try {
    const user = process.env.USER || process.env.USERNAME || userInfo().username
    return KEYCHAIN_USER_RE.test(user) ? user : 'claude-code-user'
  } catch {
    return 'claude-code-user'
  }
}

async function runSecurity(
  args: string[],
  input?: string
): Promise<{ ok: boolean; stdout: string }> {
  try {
    const res = await runProcess({
      program: '/usr/bin/security',
      args,
      input,
      maxOutputBytes: 2 * 1024 * 1024
    })
    return { ok: res.code === 0 && !res.timedOut, stdout: res.stdout }
  } catch {
    return { ok: false, stdout: '' }
  }
}

function quoteSecurityArg(value: string): string {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
}

async function writeKeychainJson(
  service: string,
  account: string,
  value: string
): Promise<boolean> {
  const hex = Buffer.from(value, 'utf8').toString('hex')
  const line = `add-generic-password -U -a ${quoteSecurityArg(account)} -s ${quoteSecurityArg(service)} -X "${hex}"\n`
  if (Buffer.byteLength(line, 'utf8') <= INTERACTIVE_LIMIT) {
    const res = await runSecurity(['-i'], line)
    if (res.ok) {
      return true
    }
  }
  const fallback = await runSecurity([
    'add-generic-password',
    '-U',
    '-a',
    account,
    '-s',
    service,
    '-X',
    hex
  ])
  return fallback.ok
}

function readCaveAccountsIndex(caveAccountsPath: string): CaveAccountEntry[] {
  if (!existsSync(caveAccountsPath)) {
    return []
  }
  try {
    const parsed: unknown = JSON.parse(readFileSync(caveAccountsPath, 'utf8'))
    const accounts = isRecord(parsed) ? parsed.accounts : undefined
    const list: unknown[] = Array.isArray(parsed) ? parsed : Array.isArray(accounts) ? accounts : []
    return list.filter(isCaveAccountEntry)
  } catch {
    return []
  }
}

function mergeOAuthAccountIntoConfig(
  configDir: string,
  oauthAccount: Record<string, unknown>
): void {
  const statePath = join(configDir, '.claude.json')
  let base: Record<string, unknown> = {}
  if (existsSync(statePath)) {
    try {
      const parsed: unknown = JSON.parse(readFileSync(statePath, 'utf8'))
      if (isRecord(parsed)) {
        base = parsed
      }
    } catch {
      base = {}
    }
  }
  base.oauthAccount = oauthAccount
  writeFileSync(statePath, `${JSON.stringify(base, null, 2)}\n`, { mode: 0o600 })
}

type OAuthCreds = Record<string, unknown>

/** Cave rotates refresh tokens, so a copy older than Cave's is dead; take Cave's when it is newer. */
export function shouldSyncCaveCredentials(cave: OAuthCreds, orca: OAuthCreds | null): boolean {
  if (typeof cave.accessToken !== 'string' || typeof cave.refreshToken !== 'string') {
    return false
  }
  if (!orca || typeof orca.refreshToken !== 'string') {
    return true
  }
  if (orca.refreshToken === cave.refreshToken && orca.accessToken === cave.accessToken) {
    return false
  }
  const expiry = (c: OAuthCreds): number => (typeof c.expiresAt === 'number' ? c.expiresAt : 0)
  return expiry(cave) >= expiry(orca)
}

function parseKeychainJson(raw: string | null): Record<string, unknown> | null {
  if (!raw) {
    return null
  }
  try {
    const parsed: unknown = JSON.parse(decodeKeychainText(raw))
    return isRecord(parsed) ? parsed : null
  } catch {
    return null
  }
}

async function keychainServices(configDir: string): Promise<string[]> {
  const canonical = await realpath(configDir).catch(() => configDir)
  return [...new Set([configDir, canonical])].map((dir) => claudeKeychainService(dir))
}

async function syncExistingAccount(
  accountId: string,
  saved: { claudeAiOauth: OAuthCreds },
  keychainUser: string
): Promise<void> {
  const home = getClaudeProfileRouter()?.accountHome(accountId)
  if (!home) {
    return
  }
  const [primary, ...aliases] = await keychainServices(home)
  const current = parseKeychainJson(await readKeychainPassword(primary, keychainUser))
  const currentCreds = isRecord(current?.claudeAiOauth) ? current.claudeAiOauth : null
  if (!shouldSyncCaveCredentials(saved.claudeAiOauth, currentCreds)) {
    return
  }
  // Keep the item's other entries (MCP logins); only the Claude login comes from Cave.
  const next = JSON.stringify({ ...current, claudeAiOauth: saved.claudeAiOauth })
  for (const service of [primary, ...aliases]) {
    await writeKeychainJson(service, keychainUser, next)
  }
  console.log(`[custom:cave-accounts] Refreshed login of account ${accountId} from Cave`)
}

let running: Promise<void> | null = null
let timer: ReturnType<typeof setInterval> | null = null
const seenCaveIds = new Set<string>()

export function importCaveClaudeAccounts(claudeAccounts: ClaudeAccountService): Promise<void> {
  if (process.platform !== 'darwin') {
    return Promise.resolve()
  }
  if (running) {
    return running
  }
  running = runImport(claudeAccounts)
    .catch((err: unknown) => {
      console.warn(
        '[custom:cave-accounts] Import failed:',
        err instanceof Error ? err.message : err
      )
    })
    .finally(() => {
      running = null
    })
  return running
}

async function runImport(claudeAccounts: ClaudeAccountService): Promise<void> {
  const cavePath = join(homedir(), '.config', 'cave', 'claude-hesaplar.json')
  const caveEntries = readCaveAccountsIndex(cavePath)
  if (caveEntries.length === 0) {
    return
  }

  const existingByEmail = new Map(
    claudeAccounts
      .listAccounts()
      .accounts.filter((a) => a.managedAuthRuntime !== 'wsl' && a.email)
      .map((a) => [a.email.trim().toLowerCase(), a.id])
  )

  const keychainUser = getKeychainAccountUser()

  for (const entry of caveEntries) {
    const read = await runSecurity([
      'find-generic-password',
      '-s',
      CAVE_KEYCHAIN_SERVICE,
      '-a',
      entry.id,
      '-w'
    ])
    if (!read.ok || !read.stdout.trim()) {
      continue
    }

    const saved = parseCaveSavedBlob(read.stdout)
    if (!saved) {
      continue
    }

    const oauthEmail =
      typeof saved.oauthAccount.emailAddress === 'string'
        ? saved.oauthAccount.emailAddress.trim().toLowerCase()
        : entry.email?.trim().toLowerCase()
    const existingId = oauthEmail ? existingByEmail.get(oauthEmail) : undefined
    const firstSeen = !seenCaveIds.has(entry.id)
    seenCaveIds.add(entry.id)
    if (existingId) {
      await syncExistingAccount(existingId, saved, keychainUser).catch((err: unknown) => {
        console.warn(
          `[custom:cave-accounts] Could not refresh ${existingId}:`,
          err instanceof Error ? err.message : err
        )
      })
      continue
    }
    // An account removed in Orca does not come back; one added in Cave since the last look does.
    if (!firstSeen) {
      continue
    }

    const signIn = await claudeAccounts.beginSignIn({ runtime: 'host' })
    try {
      mergeOAuthAccountIntoConfig(signIn.configDir, saved.oauthAccount)
      const credJson = JSON.stringify({ claudeAiOauth: saved.claudeAiOauth })
      const [servicePrimary, ...aliases] = await keychainServices(signIn.configDir)
      const okPrimary = await writeKeychainJson(servicePrimary, keychainUser, credJson)
      if (!okPrimary) {
        throw new Error('Could not write Keychain credentials for imported Claude account')
      }
      for (const service of aliases) {
        await writeKeychainJson(service, keychainUser, credJson)
      }
      await claudeAccounts.finishSignIn({ accountId: signIn.accountId, runtime: 'host' })
      if (entry.name?.trim()) {
        claudeAccounts.renameAccount(signIn.accountId, entry.name.trim())
      }
      if (oauthEmail) {
        existingByEmail.set(oauthEmail, signIn.accountId)
      }
      console.log(`[custom:cave-accounts] Imported Claude account ${oauthEmail ?? entry.id}`)
    } catch (err) {
      await claudeAccounts
        .cancelSignIn({ accountId: signIn.accountId, runtime: 'host' })
        .catch(() => {})
      console.warn(
        `[custom:cave-accounts] Skipped ${oauthEmail ?? entry.id}:`,
        err instanceof Error ? err.message : err
      )
    }
  }
}

// Cave refreshes its saved logins on its own schedule; follow it so usage keeps reading.
const SYNC_INTERVAL_MS = 5 * 60_000

/** Startup entry: runs only while the "import-cave-accounts" master switch is on. */
export function importCaveAccountsIfEnabled(
  claudeAccounts: ClaudeAccountService,
  settings: object
): void {
  if (isCustomFeatureEnabled('import-cave-accounts', settings)) {
    void importCaveClaudeAccounts(claudeAccounts)
    timer ??= setInterval(() => void importCaveClaudeAccounts(claudeAccounts), SYNC_INTERVAL_MS)
    timer.unref?.()
  }
}
