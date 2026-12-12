import { runProcess } from '@orca/process-host'
import { existsSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { realpath } from 'node:fs/promises'
import { homedir, userInfo } from 'node:os'
import { dirname, join } from 'node:path'
import { claudeKeychainService } from '../main/claude-accounts/runtime-auth/keychain'
import { readKeychainPassword } from '../main/macos-keychain/generic-password'

// Claude Code's login on this Mac: the Keychain item (`claudeAiOauth` plus MCP logins) and the
// `oauthAccount` in `.claude.json`. The main login lives in `Claude Code-credentials` and
// `~/.claude.json`; each Orca account keeps its own copy in its profile folder's item.

export type OAuthCreds = Record<string, unknown>
export type Blob = Record<string, unknown>

const KEYCHAIN_USER_RE = /^[a-zA-Z0-9._-]+$/
const INTERACTIVE_LIMIT = 4000
const TOKEN_URL = 'https://platform.claude.com/v1/oauth/token'
const PROFILE_URL = 'https://api.anthropic.com/api/oauth/profile'
// Claude Code's own OAuth client: a refresh must look exactly like the one Claude Code sends.
const CLIENT_ID = '9d1c250a-e61b-44d9-88ed-5944d1962f5e'

export function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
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

export function parseBlob(raw: string | null): Blob | null {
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

export function credsOf(blob: Blob | null): OAuthCreds | null {
  const creds = blob?.claudeAiOauth
  return isRecord(creds) && typeof creds.refreshToken === 'string' ? creds : null
}

export function sameTokens(a: OAuthCreds | null, b: OAuthCreds | null): boolean {
  return Boolean(a && b && a.accessToken === b.accessToken && a.refreshToken === b.refreshToken)
}

/** Is the access token good for at least `marginMs` more? */
export function isFresh(creds: OAuthCreds, marginMs: number, now = Date.now()): boolean {
  return (
    typeof creds.accessToken === 'string' &&
    typeof creds.expiresAt === 'number' &&
    creds.expiresAt > now + marginMs
  )
}

function keychainUser(): string {
  try {
    const user = process.env.USER || process.env.USERNAME || userInfo().username
    return KEYCHAIN_USER_RE.test(user) ? user : 'claude-code-user'
  } catch {
    return 'claude-code-user'
  }
}

async function runSecurity(args: string[], input?: string): Promise<boolean> {
  try {
    const res = await runProcess({ program: '/usr/bin/security', args, input })
    return res.code === 0 && !res.timedOut
  } catch {
    return false
  }
}

function quoteSecurityArg(value: string): string {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
}

/** Writes through `security -i` so the secret never shows in a process listing. */
async function writeKeychain(service: string, value: string): Promise<boolean> {
  const account = keychainUser()
  const hex = Buffer.from(value, 'utf8').toString('hex')
  const line = `add-generic-password -U -a ${quoteSecurityArg(account)} -s ${quoteSecurityArg(service)} -X "${hex}"\n`
  if (Buffer.byteLength(line, 'utf8') <= INTERACTIVE_LIMIT && (await runSecurity(['-i'], line))) {
    return true
  }
  return runSecurity(['add-generic-password', '-U', '-a', account, '-s', service, '-X', hex])
}

/** A login store: the main one (`configDir` undefined) or an account's profile folder. */
export type LoginStore = {
  services: string[]
  stateFile: string
}

export function mainStore(): LoginStore {
  return {
    services: [claudeKeychainService()],
    stateFile: join(homedir(), '.claude.json')
  }
}

export async function profileStore(home: string): Promise<LoginStore> {
  const canonical = await realpath(home).catch(() => home)
  return {
    services: [...new Set([home, canonical])].map((dir) => claudeKeychainService(dir)),
    stateFile: join(home, '.claude.json')
  }
}

export async function readBlob(store: LoginStore): Promise<Blob | null> {
  for (const service of store.services) {
    const blob = parseBlob(await readKeychainPassword(service, keychainUser()))
    if (blob) {
      return blob
    }
  }
  return null
}

/** Replaces only `claudeAiOauth`; the item's other entries (MCP logins) stay. */
export async function writeCreds(store: LoginStore, creds: OAuthCreds): Promise<boolean> {
  const current = (await readBlob(store)) ?? {}
  const next = JSON.stringify({ ...current, claudeAiOauth: creds })
  let ok = true
  for (const service of store.services) {
    ok = (await writeKeychain(service, next)) && ok
  }
  return ok
}

export function readOAuthAccount(store: LoginStore): Record<string, unknown> | null {
  if (!existsSync(store.stateFile)) {
    return null
  }
  try {
    const parsed: unknown = JSON.parse(readFileSync(store.stateFile, 'utf8'))
    const oauth = isRecord(parsed) ? parsed.oauthAccount : null
    return isRecord(oauth) ? oauth : null
  } catch {
    return null
  }
}

export function emailOf(oauth: Record<string, unknown> | null): string | null {
  const email = oauth?.emailAddress
  return typeof email === 'string' && email.trim() ? email.trim().toLowerCase() : null
}

/** Changes `oauthAccount` and nothing else, the way Claude Code writes: temp file, then rename. */
export function writeOAuthAccount(store: LoginStore, oauth: Record<string, unknown>): boolean {
  const path = store.stateFile
  let base: Record<string, unknown> = {}
  let mode = 0o600
  if (existsSync(path)) {
    try {
      const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'))
      if (!isRecord(parsed)) {
        return false
      }
      base = parsed
      mode = statSync(path).mode & 0o777
    } catch {
      return false
    }
  }
  base.oauthAccount = oauth
  const tmp = join(dirname(path), `.claude.json.orca-${process.pid}`)
  try {
    writeFileSync(tmp, `${JSON.stringify(base, null, 2)}\n`, { mode })
    renameSync(tmp, path)
    return true
  } catch {
    return false
  }
}

export class LoginRejectedError extends Error {}

/** The same refresh request Claude Code sends; the answer rotates the refresh token. */
export async function refreshCreds(creds: OAuthCreds, now = Date.now()): Promise<OAuthCreds> {
  const scopes = Array.isArray(creds.scopes)
    ? creds.scopes.filter((s) => typeof s === 'string')
    : []
  const body: Record<string, string> = {
    grant_type: 'refresh_token',
    refresh_token: String(creds.refreshToken),
    client_id: CLIENT_ID
  }
  if (scopes.length > 0) {
    body.scope = scopes.join(' ')
  }
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000)
  })
  const text = await res.text()
  if (
    res.status === 401 ||
    res.status === 403 ||
    (res.status === 400 && /invalid_grant/.test(text))
  ) {
    throw new LoginRejectedError(`refresh rejected (${res.status})`)
  }
  if (!res.ok) {
    throw new Error(`refresh failed (${res.status})`)
  }
  return mergeRefresh(creds, JSON.parse(text) as unknown, now)
}

export function mergeRefresh(creds: OAuthCreds, answer: unknown, now = Date.now()): OAuthCreds {
  if (
    !isRecord(answer) ||
    typeof answer.access_token !== 'string' ||
    typeof answer.expires_in !== 'number'
  ) {
    throw new Error('refresh answer has no token')
  }
  const next: OAuthCreds = {
    ...creds,
    accessToken: answer.access_token,
    expiresAt: now + answer.expires_in * 1000
  }
  if (typeof answer.refresh_token === 'string') {
    next.refreshToken = answer.refresh_token
  }
  if (typeof answer.refresh_token_expires_in === 'number') {
    next.refreshTokenExpiresAt = now + answer.refresh_token_expires_in * 1000
  }
  if (typeof answer.scope === 'string') {
    next.scopes = answer.scope.split(' ').filter(Boolean)
  }
  return next
}

/** E-mail of the token's owner, asked from the server (null when it cannot tell). */
export async function fetchOwnerEmail(creds: OAuthCreds): Promise<string | null> {
  if (!isFresh(creds, 0)) {
    return null
  }
  try {
    const res = await fetch(PROFILE_URL, {
      headers: {
        Authorization: `Bearer ${String(creds.accessToken)}`,
        'anthropic-beta': 'oauth-2025-04-20'
      },
      signal: AbortSignal.timeout(15_000)
    })
    if (!res.ok) {
      return null
    }
    const body: unknown = await res.json()
    const account = isRecord(body) ? body.account : null
    const email = isRecord(account) ? account.email : null
    return typeof email === 'string' ? email.trim().toLowerCase() : null
  } catch {
    return null
  }
}
