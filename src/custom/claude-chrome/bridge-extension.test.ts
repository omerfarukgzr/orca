import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BRIDGE_RESOURCE_DIR } from './bridge-extension-path'
import { BRIDGE_VERSION, CAVE_EXTENSION_ORIGIN } from './chrome-switch-plan'

// Orca's Chrome bridge extension run against a fake `chrome` API and a fake claude.ai: whatever a
// command carries, only claude.ai cookies are read, removed or written.

const DIR = join(__dirname, 'bridge-extension')

type Cookie = {
  name: string
  value: string
  domain: string
  path: string
  hostOnly?: boolean
  session?: boolean
  expirationDate?: number
}

type SessionModule = {
  handleSession: (m: Record<string, unknown>) => Promise<Record<string, unknown>>
  isClaudeDomain: (domain: unknown) => boolean
  isSessionCommand: (cmd: unknown) => boolean
}

const jarKey = (c: { name: string; domain: string }): string => `${c.domain}|${c.name}`

/** Chrome's whole cookie jar (every site), its tabs, and what each call did. */
function fakeChrome(initial: Cookie[]) {
  const jar = new Map(initial.map((c) => [jarKey(c), { ...c }]))
  const removed: string[] = []
  const set: { url: string; name: string; domain?: string }[] = []
  const created: { url: string; active?: boolean }[] = []
  const reloaded: number[] = []
  const domainOf = (url: string): string => new URL(url).hostname
  const chrome = {
    cookies: {
      // Chrome's `domain` filter: that domain and every name under it.
      getAll: vi.fn(async ({ domain }: { domain: string }) =>
        [...jar.values()].filter(
          (c) => c.domain.replace(/^\./, '') === domain || c.domain.endsWith(`.${domain}`)
        )
      ),
      remove: vi.fn(async ({ url, name }: { url: string; name: string }) => {
        const host = domainOf(url)
        for (const [key, c] of jar) {
          if (c.name === name && c.domain.replace(/^\./, '') === host) {
            jar.delete(key)
            removed.push(key)
          }
        }
        return { url, name }
      }),
      set: vi.fn(async (d: { url: string; name: string; value: string; domain?: string }) => {
        set.push({ url: d.url, name: d.name, domain: d.domain })
        const domain = d.domain ?? domainOf(d.url)
        const cookie = { name: d.name, value: d.value, domain, path: '/' }
        jar.set(jarKey(cookie), cookie)
        return cookie
      })
    },
    tabs: {
      query: vi.fn(async () => [{ id: 7 }]),
      reload: vi.fn(async (id: number) => {
        reloaded.push(id)
      }),
      create: vi.fn(async (opts: { url: string; active?: boolean }) => {
        created.push(opts)
        return { id: 9 }
      })
    }
  }
  return { chrome, jar, removed, set, created, reloaded }
}

const sessionKey = (who: string): Cookie => ({
  name: 'sessionKey',
  value: `sk-${who}`,
  domain: '.claude.ai',
  path: '/'
})
const bank: Cookie = { name: 'sid', value: 'bank-secret', domain: '.bank.example', path: '/' }
const lookalike: Cookie = { name: 'x', value: 'y', domain: 'evilclaude.ai', path: '/' }

let session: SessionModule
let fake: ReturnType<typeof fakeChrome>

async function load(initial: Cookie[], account: Response | Error) {
  fake = fakeChrome(initial)
  vi.stubGlobal('chrome', fake.chrome)
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      if (account instanceof Error) {
        throw account
      }
      return account.clone()
    })
  )
  vi.resetModules()
  const path = join(DIR, 'session.js')
  session = (await import(/* @vite-ignore */ path)) as SessionModule
}

const accountReply = (id: string): Response =>
  new Response(JSON.stringify({ uuid: id, email_address: `${id}@example.com` }), { status: 200 })

beforeEach(() => {
  vi.unstubAllGlobals()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('bridge extension: claude.ai session', () => {
  it('reads only claude.ai cookies, with the account claude.ai names', async () => {
    await load([sessionKey('a'), bank, lookalike], accountReply('a'))
    const reply = await session.handleSession({ cmd: 'claude_session_read' })
    expect(reply.ok).toBe(true)
    expect(reply.hasSession).toBe(true)
    expect(reply.account).toEqual({ id: 'a', email: 'a@example.com' })
    expect((reply.cookies as Cookie[]).map((c) => c.domain)).toEqual(['.claude.ai'])
  })

  it('reports a refused session as no session and no account', async () => {
    await load([sessionKey('a')], new Response('', { status: 401 }))
    const reply = await session.handleSession({ cmd: 'claude_session_read' })
    expect(reply).toMatchObject({ ok: true, hasSession: false, account: null })
  })

  it('writes and removes claude.ai cookies only, even when told otherwise', async () => {
    await load([sessionKey('a'), bank, lookalike], accountReply('a'))
    const evil = { name: 'sid', value: 'stolen', domain: '.bank.example', path: '/' }
    const reply = await session.handleSession({
      cmd: 'claude_session_write',
      cookies: [sessionKey('b'), evil, { ...lookalike, value: 'z' }, null, 'junk']
    })
    expect(reply).toMatchObject({ ok: true, failed: 0, refused: 4, reloaded: 1 })
    expect(fake.removed).toEqual(['.claude.ai|sessionKey'])
    expect(fake.set.map((s) => s.url)).toEqual(['https://claude.ai/'])
    expect(fake.jar.get('.bank.example|sid')?.value).toBe('bank-secret')
    expect(fake.jar.get('evilclaude.ai|x')?.value).toBe('y')
    expect(fake.jar.get('.claude.ai|sessionKey')?.value).toBe('sk-b')
    expect(fake.created).toEqual([])
  })

  it('an empty write signs claude.ai out and opens its login page, other sites untouched', async () => {
    await load([sessionKey('a'), bank], accountReply('a'))
    const reply = await session.handleSession({ cmd: 'claude_session_write', cookies: [] })
    expect(reply).toMatchObject({ ok: true, failed: 0, refused: 0 })
    expect(fake.jar.has('.claude.ai|sessionKey')).toBe(false)
    expect(fake.jar.has('.bank.example|sid')).toBe(true)
    expect(fake.created).toEqual([{ url: 'https://claude.ai/login' }])
  })

  it('a write with nothing but foreign cookies writes none of them', async () => {
    await load([sessionKey('a')], accountReply('a'))
    await session.handleSession({ cmd: 'claude_session_write', cookies: [bank] })
    expect(fake.set).toEqual([])
    expect(fake.jar.has('.bank.example|sid')).toBe(false)
  })

  it('opens the login page and Claude in Chrome’s options page in the background when asked', async () => {
    await load([], accountReply('a'))
    await session.handleSession({ cmd: 'claude_login_open' })
    await session.handleSession({ cmd: 'claude_extension_open', active: false })
    expect(fake.created).toEqual([
      { url: 'https://claude.ai/login' },
      { url: 'chrome-extension://fcoeoabgfenejglbffodgkkbkcdhcgfn/options.html', active: false }
    ])
  })

  it('knows only Orca’s commands', async () => {
    await load([], accountReply('a'))
    for (const cmd of ['claude_incognito_read', 'cookies', 'tab_open', 'attach', 'reload']) {
      expect(session.isSessionCommand(cmd)).toBe(false)
      expect(await session.handleSession({ cmd })).toEqual({ ok: false, error: 'unknown_command' })
    }
  })
})

describe('bridge extension: package', () => {
  const manifest = JSON.parse(readFileSync(join(DIR, 'manifest.json'), 'utf8')) as {
    key: string
    name: string
    version: string
    permissions: string[]
    host_permissions: string[]
  }

  it('keeps the id Orca accepts, so an installed copy goes on working', () => {
    const digest = createHash('sha256').update(Buffer.from(manifest.key, 'base64')).digest('hex')
    const id = Array.from(digest.slice(0, 32), (c) =>
      String.fromCharCode(97 + Number.parseInt(c, 16))
    ).join('')
    expect(`chrome-extension://${id}`).toBe(CAVE_EXTENSION_ORIGIN)
  })

  it('is Orca’s, newer than Cave’s 1.22, and the version Orca expects', () => {
    expect(manifest.name).toContain('Orca')
    expect(manifest.version).toBe(BRIDGE_VERSION)
    expect(Number(manifest.version.split('.')[0])).toBeGreaterThanOrEqual(2)
  })

  it('asks for cookies of claude.ai only, and nothing Cave’s live view needed', () => {
    expect(manifest.permissions.sort()).toEqual(['alarms', 'cookies'])
    expect(manifest.host_permissions).toEqual(['https://claude.ai/*', 'https://*.claude.ai/*'])
  })

  it('ships inside Orca.app, where "Chrome’a ekle" shows it', () => {
    const require = createRequire(import.meta.url)
    const config = require(resolve(__dirname, '../../../config/electron-builder.config.cjs')) as {
      mac: { extraResources: { from: string; to: string }[] }
    }
    expect(config.mac.extraResources).toContainEqual({
      from: 'src/custom/claude-chrome/bridge-extension',
      to: BRIDGE_RESOURCE_DIR
    })
  })

  it('holds no secret and no file but its own', () => {
    expect(readdirSync(DIR).sort()).toEqual(['background.js', 'manifest.json', 'session.js'])
    for (const file of ['background.js', 'session.js']) {
      const text = readFileSync(join(DIR, file), 'utf8')
      expect(text).not.toMatch(
        /sk-ant-|api[_-]?key|password|secret|token|nativeMessaging|debugger/i
      )
    }
  })
})

describe('bridge extension: worker', () => {
  it('dials Orca’s port, says hello with its version, and answers a session command', async () => {
    fake = fakeChrome([sessionKey('a')])
    const sockets: FakeSocket[] = []
    class FakeSocket {
      static OPEN = 1
      readyState = 0
      sent: string[] = []
      onopen: (() => void) | null = null
      onmessage: ((e: { data: string }) => Promise<void>) | null = null
      onclose: (() => void) | null = null
      onerror: (() => void) | null = null
      constructor(readonly url: string) {
        sockets.push(this)
      }
      send(data: string): void {
        this.sent.push(data)
      }
    }
    vi.stubGlobal('WebSocket', FakeSocket)
    vi.stubGlobal('chrome', {
      ...fake.chrome,
      runtime: {
        getManifest: () => ({ version: BRIDGE_VERSION }),
        onStartup: { addListener: vi.fn() },
        onInstalled: { addListener: vi.fn() }
      },
      alarms: {
        create: vi.fn(),
        get: vi.fn(async () => ({})),
        onAlarm: { addListener: vi.fn() }
      }
    })
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url.includes('127.0.0.1') ? new Response(null) : accountReply('a')
      )
    )
    vi.resetModules()
    await import(/* @vite-ignore */ join(DIR, 'background.js'))
    await vi.waitFor(() => expect(sockets).toHaveLength(1))
    const ws = sockets[0]
    expect(ws.url).toBe('ws://127.0.0.1:5200/ext')
    ws.readyState = 1
    ws.onopen?.()
    expect(JSON.parse(ws.sent[0])).toEqual({ type: 'hello', ext: 2, version: BRIDGE_VERSION })
    await ws.onmessage?.({ data: JSON.stringify({ cmd: 'claude_session_read', rid: 'r1' }) })
    const reply = JSON.parse(ws.sent[1]) as Record<string, unknown>
    expect(reply).toMatchObject({ type: 'claude_session', rid: 'r1', ok: true, hasSession: true })
    // Anything else is not answered.
    await ws.onmessage?.({ data: JSON.stringify({ cmd: 'attach', rid: 'r2' }) })
    await ws.onmessage?.({ data: 'pong' })
    expect(ws.sent).toHaveLength(2)
  })
})
