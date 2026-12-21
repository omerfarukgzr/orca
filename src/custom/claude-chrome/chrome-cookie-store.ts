import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { guardedSafeStorage } from '../../main/host/safe-storage-availability'
import { getClaudeProfileRouter } from '../../main/claude-accounts/profiles/routing/claude-profile-installed-router'
import type { KnownAccount } from './chrome-switch-plan'

// Chrome's claude.ai cookies per account (by Claude's accountUuid, as Cave kept them), encrypted with
// Orca's safeStorage. An account Chrome has no copy of yet uses the Orca browser's (custom-claude-browser,
// the same format and key), so it needs no second sign-in. Values never logged.

function dir(): string {
  const path = join(app.getPath('userData'), 'custom-claude-chrome')
  mkdirSync(path, { recursive: true })
  return path
}

const safeId = (id: string): string => id.replace(/[^\w-]/g, '_')

export async function saveChromeCookies(id: string, cookies: unknown[]): Promise<boolean> {
  try {
    const data = await guardedSafeStorage.encryptStringAsync(JSON.stringify(cookies))
    writeFileSync(join(dir(), `${safeId(id)}.cookies`), data, { mode: 0o600 })
    return true
  } catch {
    return false
  }
}

export async function loadChromeCookies(id: string): Promise<unknown[] | null> {
  const file = `${safeId(id)}.cookies`
  return (
    (await readCookieFile(join(dir(), file))) ??
    (await readCookieFile(join(app.getPath('userData'), 'custom-claude-browser', file)))
  )
}

async function readCookieFile(path: string): Promise<unknown[] | null> {
  if (!existsSync(path)) {
    return null
  }
  try {
    const { result } = await guardedSafeStorage.decryptStringAsync(readFileSync(path))
    const parsed: unknown = JSON.parse(result)
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : null
  } catch {
    return null
  }
}

function readMarker(name: string): string | null {
  const path = join(dir(), name)
  try {
    return existsSync(path) ? readFileSync(path, 'utf8').trim() || null : null
  } catch {
    return null
  }
}

function writeMarker(name: string, value: string | null): void {
  const path = join(dir(), name)
  if (value === null) {
    rmSync(path, { force: true })
  } else {
    writeFileSync(path, value)
  }
}

/** The account Claude in Chrome was last signed in to by Orca. */
export const readBoundAccount = (): string | null => readMarker('bound')
export const writeBoundAccount = (id: string | null): void => writeMarker('bound', id)
/** The account whose Chrome switch has not finished; the extension's next hello takes it up. */
export const readPendingAccount = (): string | null => readMarker('pending')
export const writePendingAccount = (id: string | null): void => writeMarker('pending', id)

/** Orca's saved Claude accounts, by the id claude.ai names them with (`oauthAccount.accountUuid`). */
export function knownClaudeAccounts(): KnownAccount[] {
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
