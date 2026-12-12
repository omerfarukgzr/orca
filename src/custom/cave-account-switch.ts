import { runProcess } from '@orca/process-host'
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { ClaudeAccountService } from '../main/claude-accounts/service'
import type { ClaudeAccountSelectionTarget } from '../main/claude-accounts/selection/runtime-selection'
import type { RateLimitService } from '../main/rate-limits/service/rate-limit-service'
import type { ClaudeRateLimitAccountsState } from '../shared/agent-accounts/managed-account-types'
import { isCustomFeatureEnabled } from './features'

const CAVE_BUNDLE_ID = 'com.omerfarukgezer.cave'
const SWITCH_TIMEOUT_MS = 20_000
const POLL_MS = 400

type Select = (
  accountId: string | null,
  target?: ClaudeAccountSelectionTarget
) => Promise<ClaudeRateLimitAccountsState>

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function readJson(path: string): unknown {
  if (!existsSync(path)) {
    return null
  }
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    return null
  }
}

/** Cave's saved account id for an e-mail (`~/.config/cave/claude-hesaplar.json`). */
export function caveAccountIdForEmail(index: unknown, email: string): string | null {
  const list = isRecord(index) && Array.isArray(index.accounts) ? index.accounts : []
  const wanted = email.trim().toLowerCase()
  for (const item of list) {
    if (
      isRecord(item) &&
      typeof item.id === 'string' &&
      typeof item.email === 'string' &&
      item.email.trim().toLowerCase() === wanted
    ) {
      return item.id
    }
  }
  return null
}

/** The account Claude Code runs on: Cave writes it to `~/.claude.json` on every switch. */
export function activeCaveAccountId(): string | null {
  const state = readJson(join(homedir(), '.claude.json'))
  const oauth = isRecord(state) ? state.oauthAccount : null
  return isRecord(oauth) && typeof oauth.accountUuid === 'string' ? oauth.accountUuid : null
}

async function caveIsRunning(): Promise<boolean> {
  const res = await runProcess({ program: '/usr/bin/pgrep', args: ['-x', 'Cave'] }).catch(
    () => null
  )
  return res?.code === 0
}

async function waitForActive(caveId: string): Promise<boolean> {
  const deadline = Date.now() + SWITCH_TIMEOUT_MS
  while (Date.now() < deadline) {
    if (activeCaveAccountId() === caveId) {
      return true
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_MS))
  }
  return false
}

async function switchThroughCave(
  claudeAccounts: ClaudeAccountService,
  rateLimits: RateLimitService,
  select: Select,
  caveId: string
): Promise<ClaudeRateLimitAccountsState> {
  // An Orca pick would send new launches to Orca's copy of the login instead of the one Cave switched.
  if (claudeAccounts.listAccounts().activeAccountId !== null) {
    await select(null, { runtime: 'host', wslDistro: null })
  }
  if (activeCaveAccountId() !== caveId) {
    if (!(await caveIsRunning())) {
      throw new Error('Cave açık değil. Claude hesabını Cave değiştirir; Cave’i açıp yeniden dene.')
    }
    const url = `cave://hesap-gec?id=${encodeURIComponent(caveId)}`
    await runProcess({ program: '/usr/bin/open', args: ['-g', '-b', CAVE_BUNDLE_ID, url] })
    if (!(await waitForActive(caveId))) {
      throw new Error('Cave hesabı değiştirmedi. Nedeni Cave menüsündeki notta yazar.')
    }
    console.log(`[custom:cave-switch] Cave switched Claude to ${caveId}`)
  }
  void rateLimits
    .refreshForClaudeAccountChange(undefined, { runtime: 'host', wslDistro: null })
    .catch(() => {})
  return claudeAccounts.listAccounts()
}

/** Routes a host account pick of an account Cave also holds to Cave's own switch. */
function caveSwitchFor(
  claudeAccounts: ClaudeAccountService,
  accountId: string | null,
  target: ClaudeAccountSelectionTarget | undefined
): string | null {
  if (
    process.platform !== 'darwin' ||
    accountId === null ||
    (target && target.runtime !== 'host') ||
    !isCustomFeatureEnabled('cave-account-switch')
  ) {
    return null
  }
  const account = claudeAccounts.listAccounts().accounts.find((a) => a.id === accountId)
  if (!account || account.managedAuthRuntime === 'wsl' || !account.email) {
    return null
  }
  const index = readJson(join(homedir(), '.config', 'cave', 'claude-hesaplar.json'))
  return caveAccountIdForEmail(index, account.email)
}

export function installCaveAccountSwitch(
  claudeAccounts: ClaudeAccountService,
  rateLimits: RateLimitService
): void {
  if (process.platform !== 'darwin') {
    return
  }
  const selectForTarget: Select = claudeAccounts.selectAccountForTarget.bind(claudeAccounts)
  const selectHost = claudeAccounts.selectAccount.bind(claudeAccounts)
  claudeAccounts.selectAccountForTarget = (accountId, target) => {
    const caveId = caveSwitchFor(claudeAccounts, accountId, target)
    return caveId
      ? switchThroughCave(claudeAccounts, rateLimits, selectForTarget, caveId)
      : selectForTarget(accountId, target)
  }
  claudeAccounts.selectAccount = (accountId) => {
    const caveId = caveSwitchFor(claudeAccounts, accountId, undefined)
    return caveId
      ? switchThroughCave(claudeAccounts, rateLimits, selectForTarget, caveId)
      : selectHost(accountId)
  }
}
