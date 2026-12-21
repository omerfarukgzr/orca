import { describe, expect, it } from 'vitest'
import type { ExtReply } from './chrome-ext-link'
import { createChromeFollow, type ChromeFollowDeps, type SavedLogin } from './chrome-follow'
import type { ClaudeChromeNote } from './chrome-note-types'

// The Chrome follow end to end: a fake Chrome (its claude.ai cookie jar behind the bridge), a fake
// cookie store, a fake AppleScript and a virtual clock. Each test is a user's story.

type Cookie = { name: string; value: string; domain: string; path: string }
type Account = { id: string; email: string }

const A: Account = { id: 'a-uuid', email: 'ali@example.com' }
const B: Account = { id: 'b-uuid', email: 'veli@example.com' }
const C: Account = { id: 'c-uuid', email: 'can@example.com' }
const X: Account = { id: 'x-uuid', email: 'yabanci@example.com' }

const sessionOf = (who: Account): Cookie[] => [
  { name: 'sessionKey', value: `sk-${who.id}`, domain: '.claude.ai', path: '/' },
  { name: 'lastActiveOrg', value: `org-${who.id}`, domain: 'claude.ai', path: '/' }
]

/** Chrome as the bridge sees it: claude.ai answers /api/account by the sessionKey in the jar. */
class FakeChrome {
  jar: Cookie[] = []
  connected = true
  /** sessionKeys claude.ai accepts, and whose they are. */
  accounts = new Map<string, Account>()
  loginTabs = 0
  extensionPages = 0
  writes: unknown[][] = []
  reads = 0
  /** Runs before each read answers: the user acting in Chrome meanwhile. */
  beforeRead: ((n: number) => void) | null = null
  /** Holds the next read until released (a slow bridge). */
  gate: Promise<void> | null = null

  constructor(...known: Account[]) {
    for (const a of known) {
      this.accounts.set(`sk-${a.id}`, a)
    }
  }

  signIn(who: Account): void {
    this.jar = sessionOf(who)
  }

  account(): Account | null {
    const key = this.jar.find((c) => c.name === 'sessionKey')?.value
    return key ? (this.accounts.get(key) ?? null) : null
  }

  async ask(message: ExtReply): Promise<ExtReply | null> {
    if (!this.connected) {
      return null
    }
    switch (message.cmd) {
      case 'claude_session_read': {
        this.reads++
        if (this.gate) {
          const gate = this.gate
          this.gate = null
          await gate
        }
        this.beforeRead?.(this.reads)
        if (!this.connected) {
          return null
        }
        const who = this.account()
        return {
          ok: true,
          cookies: this.jar.map((c) => ({ ...c })),
          hasSession: who !== null,
          account: who ? { id: who.id, email: who.email } : null
        }
      }
      case 'claude_session_write': {
        const cookies = message.cookies as Cookie[]
        this.writes.push(cookies)
        this.jar = cookies.map((c) => ({ ...c }))
        if (cookies.length === 0) {
          this.loginTabs++
        }
        return { ok: true, failed: 0 }
      }
      case 'claude_login_open':
        this.loginTabs++
        return { ok: true }
      case 'claude_extension_open':
        this.extensionPages++
        return { ok: true }
      default:
        return { ok: false, error: 'unknown' }
    }
  }
}

class FakeStore {
  files = new Map<string, unknown[]>()
  locked = false
  saveFails = false
  markers = new Map<string, string>()
  saves: string[] = []

  async load(id: string): Promise<SavedLogin> {
    if (this.locked) {
      return { kind: 'locked' }
    }
    const cookies = this.files.get(id)
    return cookies ? { kind: 'ok', cookies } : { kind: 'missing' }
  }

  async save(id: string, cookies: unknown[]): Promise<boolean> {
    if (this.locked || this.saveFails) {
      return false
    }
    this.saves.push(id)
    this.files.set(id, cookies)
    return true
  }

  marker = (name: string): string | null => this.markers.get(name) ?? null
  setMarker = (name: string, value: string | null): void => {
    if (value === null) {
      this.markers.delete(name)
    } else {
      this.markers.set(name, value)
    }
  }
}

function setup(opts: { chrome?: FakeChrome; store?: FakeStore; known?: Account[] } = {}) {
  const chrome = opts.chrome ?? new FakeChrome(A, B, C)
  const store = opts.store ?? new FakeStore()
  const state = {
    active: A.id as string | null,
    enabled: true,
    clock: 0,
    notes: [] as ClaudeChromeNote[],
    pressed: [] as string[],
    pressResult: null as string | null,
    linkOpen: false,
    ensured: 0,
    closed: 0,
    /** Runs on each sleep with the clock after it: time passing for the user. */
    onSleep: null as ((clock: number) => void) | null,
    log: [] as { event: string; data?: Record<string, unknown> }[]
  }
  const deps: ChromeFollowDeps = {
    enabled: () => state.enabled,
    activeAccount: () => state.active,
    known: () => opts.known ?? [A, B, C],
    link: {
      ensure: async () => {
        state.ensured++
        state.linkOpen = true
        return 'listening'
      },
      waitFor: async () => chrome.connected,
      ask: (message) => chrome.ask(message),
      connected: () => chrome.connected,
      isOpen: () => state.linkOpen,
      close: () => {
        state.closed++
        state.linkOpen = false
      }
    },
    store: {
      load: (id) => store.load(id),
      save: (id, cookies) => store.save(id, cookies),
      readBound: () => store.marker('bound'),
      writeBound: (id) => store.setMarker('bound', id),
      readPending: () => store.marker('pending'),
      writePending: (id) => store.setMarker('pending', id)
    },
    login: {
      press: async (email) => {
        state.pressed.push(email)
        return state.pressResult
      },
      consentOpen: async () => false
    },
    note: (note) => state.notes.push(note),
    log: (event, data) => state.log.push({ event, data }),
    sleep: async (ms) => {
      state.clock += ms
      state.onSleep?.(state.clock)
      await Promise.resolve()
    },
    now: () => state.clock
  }
  const follow = createChromeFollow(deps)
  const switchTo = async (who: Account): Promise<void> => {
    state.active = who.id
    follow.follow()
    await follow.idle()
  }
  const lastNote = (): ClaudeChromeNote => state.notes.at(-1) ?? null
  return { chrome, store, state, follow, switchTo, lastNote }
}

const sessionKeyOf = (cookies: unknown[] | undefined): string | undefined =>
  (cookies as Cookie[] | undefined)?.find((c) => c.name === 'sessionKey')?.value

describe('Chrome follows the Claude account', () => {
  it('A → B asks for a sign-in once; A → B again restores both without asking', async () => {
    const t = setup()
    t.chrome.signIn(A)
    // Chrome's bridge says hello at launch: the login Chrome is on is kept.
    t.follow.hello()
    await t.follow.idle()
    expect(sessionKeyOf(t.store.files.get(A.id))).toBe('sk-a-uuid')

    // B has no saved login: Chrome is emptied, the user signs in to B once.
    t.state.onSleep = () => t.chrome.jar.length === 0 && t.chrome.signIn(B)
    await t.switchTo(B)
    expect(t.chrome.loginTabs).toBe(1)
    expect(sessionKeyOf(t.store.files.get(B.id))).toBe('sk-b-uuid')
    expect(t.store.marker('bound')).toBe(B.id)
    expect(t.state.pressed).toEqual([B.email])
    t.state.onSleep = null

    await t.switchTo(A)
    expect(t.chrome.account()).toEqual(A)
    await t.switchTo(B)
    expect(t.chrome.account()).toEqual(B)
    expect(t.chrome.loginTabs).toBe(1)
    expect(t.state.pressed).toEqual([B.email, A.email, B.email])
    expect(t.store.marker('bound')).toBe(B.id)
    expect(t.store.marker('pending')).toBeNull()
    expect(t.lastNote()).toBeNull()
  })

  it('a restored login read slowly once is not taken for a missing one', async () => {
    const t = setup()
    t.chrome.signIn(A)
    t.store.files.set(B.id, sessionOf(B))
    // The bridge answers nothing to the first read after the write (service worker restarting).
    let dropped = false
    const ask = t.chrome.ask.bind(t.chrome)
    t.chrome.ask = async (message) => {
      if (message.cmd === 'claude_session_read' && t.chrome.writes.length === 1 && !dropped) {
        dropped = true
        return null
      }
      return ask(message)
    }
    await t.switchTo(B)
    expect(t.chrome.account()).toEqual(B)
    expect(t.chrome.loginTabs).toBe(0)
    expect(t.store.marker('bound')).toBe(B.id)
  })

  it('a switch cut short (Orca quit) is finished at the bridge’s next hello', async () => {
    const t = setup()
    // Orca had written B's cookies, then quit before Claude in Chrome was moved.
    t.chrome.signIn(B)
    t.store.files.set(B.id, sessionOf(B))
    t.store.setMarker('pending', B.id)
    t.store.setMarker('bound', 'none')
    t.state.active = B.id
    t.follow.hello()
    await t.follow.idle()
    expect(t.state.pressed).toEqual([B.email])
    expect(t.store.marker('bound')).toBe(B.id)
    expect(t.store.marker('pending')).toBeNull()
  })

  it('two switches back to back end on the second account, the first never saves over it', async () => {
    const t = setup()
    t.chrome.signIn(A)
    t.store.files.set(A.id, sessionOf(A))
    t.store.setMarker('bound', A.id)
    // A → B: B has no saved login, Chrome waits for the user...
    t.state.active = B.id
    t.follow.follow()
    let switchedBack = false
    t.state.onSleep = () => {
      // ...who switches back to A in Orca before signing in.
      if (!switchedBack) {
        switchedBack = true
        t.state.active = A.id
        t.follow.follow()
      }
    }
    await t.follow.idle()
    expect(t.chrome.account()).toEqual(A)
    expect(t.store.files.has(B.id)).toBe(false)
    expect(sessionKeyOf(t.store.files.get(A.id))).toBe('sk-a-uuid')
    expect(t.store.marker('bound')).toBe(A.id)
    expect(t.store.marker('pending')).toBeNull()
  })

  it('a slow first read of an older switch is dropped when a newer one starts', async () => {
    const t = setup()
    t.chrome.signIn(A)
    t.store.files.set(B.id, sessionOf(B))
    t.store.setMarker('bound', A.id)
    let release = (): void => {}
    t.chrome.gate = new Promise((r) => (release = r))
    t.state.active = B.id
    t.follow.follow()
    await Promise.resolve()
    t.state.active = A.id
    t.follow.follow()
    release()
    await t.follow.idle()
    expect(t.chrome.writes).toEqual([])
    expect(t.chrome.account()).toEqual(A)
    expect(t.state.pressed).toEqual([])
  })

  it('without the bridge it says so with the install step and keeps the switch for later', async () => {
    const t = setup()
    t.chrome.connected = false
    await t.switchTo(B)
    const note = t.lastNote()
    expect(note?.state).toBe('failed')
    expect(note?.text).toContain('Chrome takip etmedi')
    expect(note?.action).toBe('install_bridge')
    expect(t.store.marker('pending')).toBe(B.id)

    // The bridge connects (installed now, or Chrome opened): the switch goes on by itself.
    t.chrome.connected = true
    t.chrome.signIn(A)
    t.store.files.set(B.id, sessionOf(B))
    t.follow.hello()
    await t.follow.idle()
    expect(t.chrome.account()).toEqual(B)
    expect(t.store.marker('pending')).toBeNull()
  })

  it('a bridge that drops while waiting for the sign-in stops at once and keeps the switch', async () => {
    const t = setup()
    t.chrome.signIn(A)
    t.state.onSleep = () => {
      t.chrome.connected = false
    }
    await t.switchTo(B)
    // Far less than the five-minute sign-in wait.
    expect(t.state.clock).toBeLessThan(60_000)
    expect(t.lastNote()?.text).toContain('Chrome takip etmedi')
    expect(t.store.marker('pending')).toBe(B.id)
  })

  it('a locked safeStorage leaves Chrome and every saved login as they are', async () => {
    const t = setup()
    t.chrome.signIn(A)
    t.store.files.set(A.id, sessionOf(A))
    t.store.files.set(B.id, sessionOf(B))
    t.store.locked = true
    await t.switchTo(B)
    expect(t.chrome.account()).toEqual(A)
    expect(t.chrome.writes).toEqual([])
    expect(t.chrome.loginTabs).toBe(0)
    expect(t.store.files.has(A.id)).toBe(true)
    expect(t.store.files.has(B.id)).toBe(true)
    expect(t.lastNote()?.state).toBe('failed')
  })

  it('a locked safeStorage with Chrome signed out asks for no sign-in it could not keep', async () => {
    const t = setup()
    t.store.files.set(B.id, sessionOf(B))
    t.store.locked = true
    await t.switchTo(B)
    expect(t.chrome.writes).toEqual([])
    expect(t.chrome.loginTabs).toBe(0)
    expect(t.store.files.has(B.id)).toBe(true)
    expect(t.lastNote()?.state).toBe('failed')
    expect(t.lastNote()?.text).toContain('Keychain')
  })

  it('a missing saved login (unreadable file) goes through one sign-in, nothing crashes', async () => {
    const t = setup()
    t.chrome.signIn(A)
    t.state.onSleep = () => t.chrome.jar.length === 0 && t.chrome.signIn(B)
    await t.switchTo(B)
    expect(t.chrome.account()).toEqual(B)
    expect(t.store.marker('bound')).toBe(B.id)
  })

  it('only claude.ai cookies are saved and written back', async () => {
    const t = setup()
    const foreign = { name: 'sid', value: 'bank', domain: '.example.com', path: '/' }
    const lookalike = { name: 'x', value: 'y', domain: 'evilclaude.ai', path: '/' }
    t.chrome.jar = [...sessionOf(A), foreign, lookalike]
    t.store.files.set(B.id, [...sessionOf(B), foreign])
    await t.switchTo(B)
    const savedA = t.store.files.get(A.id) as Cookie[]
    expect(savedA.map((c) => c.domain)).toEqual(['.claude.ai', 'claude.ai'])
    const written = t.chrome.writes[0] as Cookie[]
    expect(written.map((c) => c.domain)).toEqual(['.claude.ai', 'claude.ai'])
  })

  it('with the feature off nothing is touched', async () => {
    const t = setup()
    t.state.enabled = false
    t.chrome.signIn(A)
    t.store.setMarker('pending', B.id)
    await t.switchTo(B)
    t.follow.hello()
    t.follow.followSetting()
    await t.follow.idle()
    expect(t.chrome.reads).toBe(0)
    expect(t.chrome.writes).toEqual([])
    expect(t.store.saves).toEqual([])
    expect(t.state.ensured).toBe(0)
    expect(t.store.marker('pending')).toBe(B.id)
    expect(t.state.notes).toEqual([])
  })

  it('a sign-in to another account while waiting is never saved as the target', async () => {
    const t = setup()
    t.chrome.signIn(A)
    // The user signs in to C by mistake, then gives up.
    t.state.onSleep = () => t.chrome.jar.length === 0 && t.chrome.signIn(C)
    await t.switchTo(B)
    expect(t.store.files.has(B.id)).toBe(false)
    expect(t.store.marker('bound')).not.toBe(B.id)
    expect(t.lastNote()?.state).toBe('failed')
  })

  it('a Chrome signed in by hand to another known account is saved as that account', async () => {
    const t = setup()
    // Orca thinks A, but the user signed Chrome in to C.
    t.chrome.signIn(C)
    t.store.files.set(B.id, sessionOf(B))
    await t.switchTo(B)
    expect(sessionKeyOf(t.store.files.get(C.id))).toBe('sk-c-uuid')
    expect(t.store.files.has(A.id)).toBe(false)
    expect(t.chrome.account()).toEqual(B)
  })

  it('a Chrome signed in to an account Orca does not know is left alone', async () => {
    const chrome = new FakeChrome(A, B, C, X)
    const t = setup({ chrome })
    chrome.signIn(X)
    t.store.files.set(B.id, sessionOf(B))
    await t.switchTo(B)
    expect(chrome.account()).toEqual(X)
    expect(chrome.writes).toEqual([])
    expect(t.store.saves).toEqual([])
    expect(t.lastNote()?.state).toBe('failed')
  })

  it('a login already on the target is kept as its saved copy', async () => {
    const t = setup()
    t.chrome.signIn(B)
    t.store.setMarker('bound', B.id)
    await t.switchTo(B)
    expect(sessionKeyOf(t.store.files.get(B.id))).toBe('sk-b-uuid')
    expect(t.chrome.writes).toEqual([])
  })
})
