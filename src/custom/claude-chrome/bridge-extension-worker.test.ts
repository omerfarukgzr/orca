import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BRIDGE_VERSION, bridgeState } from './chrome-switch-plan'

// The bridge's service worker against a fake `chrome`, a fake port probe and a fake WebSocket: a probe
// or a socket that never answers must not stop the next alarm from dialing Orca again.

const DIR = join(__dirname, 'bridge-extension')
const ALARM = 'orca-baglan'

type Listener = (...args: unknown[]) => void

class FakeSocket {
  static OPEN = 1
  static all: FakeSocket[] = []
  readyState = 0
  sent: string[] = []
  closed = false
  onopen: (() => void) | null = null
  onmessage: ((e: { data: string }) => Promise<void>) | null = null
  onclose: (() => void) | null = null
  onerror: (() => void) | null = null
  constructor(readonly url: string) {
    FakeSocket.all.push(this)
  }
  send(data: string): void {
    this.sent.push(data)
  }
  close(): void {
    this.closed = true
    this.readyState = 3
  }
}

type Probe = { signal?: AbortSignal; settle: (up: boolean) => void }

/** Loads background.js with every probe left pending until the test answers it. */
async function startWorker(alarmExists = true) {
  const probes: Probe[] = []
  const listeners: Record<string, Listener[]> = { alarm: [], startup: [], installed: [] }
  const alarms = {
    create: vi.fn(async () => {}),
    get: vi.fn(async () => (alarmExists ? { name: ALARM } : undefined)),
    onAlarm: { addListener: (f: Listener) => listeners.alarm.push(f) }
  }
  vi.stubGlobal('WebSocket', FakeSocket)
  vi.stubGlobal('chrome', {
    runtime: {
      getManifest: () => ({ version: BRIDGE_VERSION }),
      onStartup: { addListener: (f: Listener) => listeners.startup.push(f) },
      onInstalled: { addListener: (f: Listener) => listeners.installed.push(f) }
    },
    alarms,
    cookies: {},
    tabs: {}
  })
  vi.stubGlobal(
    'fetch',
    vi.fn(
      (_url: string, init?: { signal?: AbortSignal }) =>
        new Promise<Response>((resolve, reject) => {
          const settle = (up: boolean): void =>
            up ? resolve(new Response(null)) : reject(new TypeError('Failed to fetch'))
          probes.push({ signal: init?.signal, settle })
          init?.signal?.addEventListener('abort', () => reject(init.signal?.reason))
        })
    )
  )
  vi.resetModules()
  await import(/* @vite-ignore */ join(DIR, 'background.js'))
  const fire = (name: keyof typeof listeners, arg?: unknown): void => {
    for (const f of listeners[name]) {
      f(arg)
    }
  }
  return { probes, listeners, alarms, fire }
}

let timeouts: AbortController[]

beforeEach(() => {
  FakeSocket.all = []
  timeouts = []
  // The probe's time limit, run by the test: aborting the controller is the limit running out.
  vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => {
    const c = new AbortController()
    timeouts.push(c)
    return c.signal
  })
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('bridge extension: worker keeps dialing', () => {
  it('a probe that hangs gives up, and the next alarm probes again and connects', async () => {
    const w = await startWorker()
    await vi.waitFor(() => expect(w.probes).toHaveLength(1))
    // The first probe never answers. Alarms come while it hangs: no second probe yet.
    w.fire('alarm', { name: ALARM })
    expect(w.probes).toHaveLength(1)
    // Its time limit runs out; the next alarm tries again.
    for (const c of timeouts) {
      c.abort(new DOMException('timed out', 'TimeoutError'))
    }
    await vi.waitFor(() => {
      w.fire('alarm', { name: ALARM })
      expect(w.probes).toHaveLength(2)
    })
    w.probes[1].settle(true)
    await vi.waitFor(() => expect(FakeSocket.all).toHaveLength(1))
    expect(FakeSocket.all[0].url).toBe('ws://127.0.0.1:5200/ext')
  })

  it('a probe that is refused lets the next alarm try again', async () => {
    const w = await startWorker()
    await vi.waitFor(() => expect(w.probes).toHaveLength(1))
    w.probes[0].settle(false)
    await vi.waitFor(() => {
      w.fire('alarm', { name: ALARM })
      expect(w.probes).toHaveLength(2)
    })
    expect(FakeSocket.all).toHaveLength(0)
  })

  it('a socket stuck connecting is dropped, and the next alarm dials again', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
    const w = await startWorker()
    await vi.waitFor(() => expect(w.probes).toHaveLength(1))
    w.probes[0].settle(true)
    await vi.waitFor(() => expect(FakeSocket.all).toHaveLength(1))
    // Never opens. Alarms meanwhile do nothing.
    w.fire('alarm', { name: ALARM })
    await Promise.resolve()
    expect(w.probes).toHaveLength(1)
    vi.advanceTimersByTime(10_000)
    expect(FakeSocket.all[0].closed).toBe(true)
    w.fire('alarm', { name: ALARM })
    await vi.waitFor(() => expect(w.probes).toHaveLength(2))
    w.probes[1].settle(true)
    await vi.waitFor(() => expect(FakeSocket.all).toHaveLength(2))
    // The new socket opens and says hello with 2.1.
    const ws = FakeSocket.all[1]
    ws.readyState = 1
    ws.onopen?.()
    expect(JSON.parse(ws.sent[0])).toEqual({ type: 'hello', ext: 2, version: BRIDGE_VERSION })
    vi.advanceTimersByTime(10_000)
    expect(ws.closed).toBe(false)
  })

  it('install, browser start and a worker start each dial Orca and make the missing alarm', async () => {
    const w = await startWorker(false)
    expect(w.listeners.installed).toHaveLength(1)
    expect(w.listeners.startup).toHaveLength(1)
    expect(w.listeners.alarm).toHaveLength(1)
    // The worker's own start (as Chrome runs it after "Paketlenmemiş yükle" or a wake-up).
    await vi.waitFor(() => expect(w.probes).toHaveLength(1))
    await vi.waitFor(() =>
      expect(w.alarms.create).toHaveBeenCalledWith(ALARM, { periodInMinutes: 0.5 })
    )
    for (const event of ['installed', 'startup'] as const) {
      w.probes.at(-1)?.settle(false)
      const before = w.probes.length
      await vi.waitFor(() => {
        w.fire(event, { reason: 'install' })
        expect(w.probes.length).toBeGreaterThan(before)
      })
    }
    expect(w.alarms.get.mock.calls.length).toBeGreaterThanOrEqual(3)
  })

  it('keeps an alarm that is there', async () => {
    const w = await startWorker(true)
    await vi.waitFor(() => expect(w.alarms.get).toHaveBeenCalled())
    await Promise.resolve()
    expect(w.alarms.create).not.toHaveBeenCalled()
  })
})

describe('bridge version', () => {
  it('ships 2.1 and Orca calls 2.0 outdated', () => {
    const manifest = JSON.parse(readFileSync(join(DIR, 'manifest.json'), 'utf8'))
    expect(manifest.version).toBe('2.1')
    expect(BRIDGE_VERSION).toBe('2.1')
    expect(bridgeState(true, '2.0', true)).toBe('outdated')
    expect(bridgeState(true, '1.22', true)).toBe('outdated')
    expect(bridgeState(true, '2.1', true)).toBe('connected')
  })
})
