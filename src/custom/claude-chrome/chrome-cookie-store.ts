import { app } from 'electron'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { guardedSafeStorage } from '../../main/host/safe-storage-availability'
import { getClaudeProfileRouter } from '../../main/claude-accounts/profiles/routing/claude-profile-installed-router'
import { createCookieFiles } from './chrome-cookie-files'
import type { KnownAccount } from './chrome-switch-plan'

// Chrome's claude.ai cookies per account, in Orca's userData; the files themselves: chrome-cookie-files.ts.

export const chromeCookieDir = (): string => join(app.getPath('userData'), 'custom-claude-chrome')
export const browserCookieDir = (): string => join(app.getPath('userData'), 'custom-claude-browser')

export const safeStorageCipher = {
  available: () => guardedSafeStorage.isAsyncEncryptionAvailable(),
  encrypt: (plain: string) => guardedSafeStorage.encryptStringAsync(plain),
  decrypt: async (data: Buffer) => (await guardedSafeStorage.decryptStringAsync(data)).result
}

export const chromeCookieFiles = createCookieFiles({
  dir: chromeCookieDir,
  fallbackDir: browserCookieDir,
  cipher: safeStorageCipher
})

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
