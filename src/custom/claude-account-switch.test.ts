import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type * as LoginStore from './claude-login-store'

// Orca's Claude account switch against an in-memory Keychain and `.claude.json`: switches made close
// together, and a `.claude.json` that cannot be written, must never put one account's token in
// another account's copy.

type Creds = { accessToken: string; refreshToken: string; expiresAt: number }
type Store = { services: string[]; stateFile: string }

const mem = vi.hoisted(() => ({
  keychain: new Map<string, Record<string, unknown>>(),
  json: new Map<string, Record<string, unknown>>(),
  failJson: false,
  online: true,
  /** accessToken → owner's e-mail, as the profile endpoint would answer. */
  owners: new Map<string, string>()
}))

vi.mock('@orca/process-host', () => ({ runProcess: vi.fn() }))
vi.mock('../main/macos-keychain/generic-password', () => ({ readKeychainPassword: vi.fn() }))
vi.mock('./event-log/custom-log', () => ({ customLog: vi.fn() }))
vi.mock('./features', () => ({ isCustomFeatureEnabled: () => true }))
vi.mock('../main/claude-accounts/profiles/routing/claude-profile-installed-router', () => ({
  getClaudeProfileRouter: () => ({ accountHome: (id: string) => `/profiles/${id}` })
}))
vi.mock('./claude-login-store', async (importOriginal) => {
  const real = await importOriginal<typeof LoginStore>()
  return {
    ...real,
    mainStore: (): Store => ({ services: ['main'], stateFile: '/home/.claude.json' }),
    profileStore: async (home: string): Promise<Store> => ({
      services: [home],
      stateFile: `${home}/.claude.json`
    }),
    readBlob: async (store: Store) => mem.keychain.get(store.services[0]) ?? null,
    writeCreds: async (store: Store, creds: Record<string, unknown>) => {
      const current = mem.keychain.get(store.services[0]) ?? {}
      mem.keychain.set(store.services[0], { ...current, claudeAiOauth: creds })
      return true
    },
    readOAuthAccount: (store: Store) =>
      (mem.json.get(store.stateFile)?.oauthAccount as Record<string, unknown>) ?? null,
    writeOAuthAccount: (store: Store, oauth: Record<string, unknown>) => {
      if (mem.failJson && store.stateFile === '/home/.claude.json') {
        return false
      }
      mem.json.set(store.stateFile, { oauthAccount: oauth })
      return true
    },
    refreshCreds: async () => {
      throw new Error('offline')
    },
    fetchOwnerEmail: async (creds: Record<string, unknown>) =>
      mem.online ? (mem.owners.get(String(creds.accessToken)) ?? null) : null
  }
})

const FAR = Date.now() + 365 * 24 * 3_600_000
const ids = ['a', 'b', 'c'] as const
type Id = (typeof ids)[number]
const email = (id: Id): string => `${id}@example.com`
const credsOf = (id: Id, n = 0): Creds => ({
  accessToken: `at-${id}-${n}`,
  refreshToken: `rt-${id}-${n}`,
  expiresAt: FAR
})
const keychainOf = (service: string): Creds | undefined =>
  mem.keychain.get(service)?.claudeAiOauth as Creds | undefined
const mainEmail = (): unknown =>
  (mem.json.get('/home/.claude.json')?.oauthAccount as Record<string, unknown> | undefined)
    ?.emailAddress

async function install() {
  vi.resetModules()
  const { installClaudeAccountSwitch } = await import('./claude-account-switch')
  const accounts = ids.map((id) => ({ id, email: email(id), managedAuthRuntime: 'host' }))
  const service = {
    listAccounts: () => ({ accounts, activeAccountId: null }),
    selectAccount: vi.fn(async () => service.listAccounts()),
    selectAccountForTarget: vi.fn(async () => service.listAccounts())
  }
  const rateLimits = {
    refreshForClaudeAccountChange: vi.fn(async () => {}),
    fetchInactiveClaudeAccountsOnOpen: vi.fn(async () => {})
  }
  installClaudeAccountSwitch(service as never, rateLimits as never)
  return (id: Id) => (service.selectAccount as unknown as (id: string) => Promise<unknown>)(id)
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubEnv('CLAUDE_CONFIG_DIR', '')
  vi.stubEnv('ORCA_DEV_USER_DATA_PATH', '')
  mem.keychain.clear()
  mem.json.clear()
  mem.owners.clear()
  mem.failJson = false
  mem.online = true
  for (const id of ids) {
    const creds = credsOf(id)
    mem.keychain.set(`/profiles/${id}`, { claudeAiOauth: creds })
    mem.json.set(`/profiles/${id}/.claude.json`, {
      oauthAccount: { emailAddress: email(id), accountUuid: `${id}-uuid` }
    })
    mem.owners.set(creds.accessToken, email(id))
  }
  // Claude Code runs on A.
  mem.keychain.set('main', { claudeAiOauth: credsOf('a'), mcpOAuth: { keep: true } })
  mem.json.set('/home/.claude.json', {
    oauthAccount: { emailAddress: email('a'), accountUuid: 'a-uuid' }
  })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

describe.runIf(process.platform === 'darwin')('Claude account switch', () => {
  it('A → B → A within the check window stays on A (online)', async () => {
    const select = await install()
    await select('b')
    await vi.advanceTimersByTimeAsync(10_000)
    await select('a')
    // The first switch's check (35 s after it) runs now.
    await vi.advanceTimersByTimeAsync(26_000)
    expect(keychainOf('main')?.accessToken).toBe('at-a-0')
    expect(mainEmail()).toBe(email('a'))
    await vi.advanceTimersByTimeAsync(60_000)
    expect(keychainOf('main')?.accessToken).toBe('at-a-0')
    expect(mainEmail()).toBe(email('a'))
  })

  it('A → B → A offline never leaves .claude.json on another account than the Keychain', async () => {
    mem.online = false
    const select = await install()
    await select('b')
    await vi.advanceTimersByTimeAsync(10_000)
    await select('a')
    await vi.advanceTimersByTimeAsync(26_000)
    expect(keychainOf('main')?.accessToken).toBe('at-a-0')
    expect(mainEmail()).toBe(email('a'))
    // A later switch saves the main login into the account it belongs to, and only that one.
    await select('c')
    expect(keychainOf('/profiles/b')?.accessToken).toBe('at-b-0')
    expect(keychainOf('/profiles/a')?.accessToken).toBe('at-a-0')
  })

  it('a session writing the old account back after the switch is put right', async () => {
    const select = await install()
    await select('b')
    // A Claude Code session with a 30 s Keychain cache renews A's token and writes it back.
    mem.keychain.set('main', { claudeAiOauth: credsOf('a', 1), mcpOAuth: { keep: true } })
    mem.owners.set('at-a-1', email('a'))
    await vi.advanceTimersByTimeAsync(36_000)
    expect(keychainOf('main')?.accessToken).toBe('at-b-0')
    expect(keychainOf('/profiles/a')?.accessToken).toBe('at-a-1')
    expect(mem.keychain.get('main')?.mcpOAuth).toEqual({ keep: true })
  })

  it('a .claude.json that cannot be written fails the switch and keeps every copy its own', async () => {
    const select = await install()
    mem.failJson = true
    await expect(select('b')).rejects.toThrow()
    expect(keychainOf('main')?.accessToken).toBe('at-a-0')
    mem.failJson = false
    await select('c')
    expect(keychainOf('/profiles/a')?.accessToken).toBe('at-a-0')
    expect(keychainOf('/profiles/b')?.accessToken).toBe('at-b-0')
    expect(keychainOf('main')?.accessToken).toBe('at-c-0')
    expect(mainEmail()).toBe(email('c'))
  })
})
