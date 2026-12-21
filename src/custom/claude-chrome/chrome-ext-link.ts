import { randomUUID } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import { WebSocketServer, type WebSocket } from 'ws'
import { customLog } from '../event-log/custom-log'
import { isChromePeer } from './chrome-peer-check'
import { allowsExtension } from './chrome-switch-plan'

// Orca's Chrome bridge (bridge-extension/, or the Cave extension it replaces, same id) dials
// `ws://127.0.0.1:5200/ext` every 30 s. Orca answers on that address with the claude.ai session
// commands only. A loopback peer with the extension's Origin, owned by a Google-signed process, is
// accepted; while a connection is alive (the extension pings every 20 s) a second one is refused.
// Replies carry cookies: they are never logged.

export const EXT_PORT = 5200
const HOST = '127.0.0.1'
const LOG = 'claude-account-switch'

export type ExtReply = Record<string, unknown>
export type ListenState = 'listening' | 'port_busy' | 'error'

let server: Server | null = null
let listening: Promise<ListenState> | null = null
let current: WebSocket | null = null
let lastSeen = 0
const ALIVE_MS = 45_000
const waiting = new Map<string, { ws: WebSocket; done: (reply: ExtReply | null) => void }>()
const helloListeners = new Set<() => void>()
const changeListeners = new Set<() => void>()
/** The connected bridge's version, from its hello; null before the hello or with none connected. */
let helloVersion: string | null = null
let lastListenState: ListenState | null = null

export const connectedBridgeVersion = (): string | null =>
  isExtensionConnected() ? helloVersion : null

/** Runs when the bridge connects, says hello or goes away. */
export function onBridgeChange(listener: () => void): () => void {
  changeListeners.add(listener)
  return () => changeListeners.delete(listener)
}

const changed = (): void => {
  for (const listener of changeListeners) {
    listener()
  }
}

/** Commands sent over `ws` get no answer now: they end at once instead of at their timeout. */
function dropWaiting(ws: WebSocket | null): void {
  for (const [rid, entry] of waiting) {
    if (ws === null || entry.ws === ws) {
      waiting.delete(rid)
      entry.done(null)
    }
  }
}

export const isExtensionConnected = (): boolean => current?.readyState === 1
const hasLiveConnection = (): boolean => isExtensionConnected() && Date.now() - lastSeen < ALIVE_MS
export const isExtensionLinkOpen = (): boolean => server !== null || listening !== null

/** Runs on every hello from the extension (a new connection or a restarted service worker). */
export function onExtensionHello(listener: () => void): () => void {
  helloListeners.add(listener)
  return () => helloListeners.delete(listener)
}

function attach(ws: WebSocket): void {
  const old = current
  current = ws
  lastSeen = Date.now()
  helloVersion = null
  old?.close()
  dropWaiting(old)
  customLog(LOG, 'chrome ext connected')
  changed()
  ws.on('message', (data, isBinary) => {
    if (current !== ws || isBinary) {
      return
    }
    lastSeen = Date.now()
    const text = data.toString()
    if (text === 'ping') {
      ws.send('pong')
      return
    }
    let message: unknown
    try {
      message = JSON.parse(text)
    } catch {
      return
    }
    if (!message || typeof message !== 'object') {
      return
    }
    const m = message as ExtReply
    if (m.type === 'claude_session' && typeof m.rid === 'string') {
      const entry = waiting.get(m.rid)
      waiting.delete(m.rid)
      entry?.done(m)
    } else if (m.type === 'hello') {
      helloVersion = typeof m.version === 'string' ? m.version : null
      customLog(LOG, 'chrome ext hello', { version: helloVersion })
      changed()
      for (const listener of helloListeners) {
        listener()
      }
    }
    // Tab reports and the live view's messages are Cave's; Orca ignores them.
  })
  ws.on('close', () => {
    dropWaiting(ws)
    if (current === ws) {
      current = null
      helloVersion = null
      customLog(LOG, 'chrome ext disconnected')
      changed()
    }
  })
  ws.on('error', () => {})
}

function open(): Promise<ListenState> {
  const wss = new WebSocketServer({ noServer: true })
  const http = createServer((_req, res) => {
    // The extension probes with HEAD /api/ping first: any answer means someone listens.
    res.writeHead(404).end()
  })
  http.on('upgrade', (req, socket, head) => {
    const path = (req.url ?? '').split('?')[0]
    const refuse = (reason: string): void => {
      customLog(LOG, 'chrome ext refused', { path, reason })
      socket.end('HTTP/1.1 403 Forbidden\r\n\r\n')
    }
    if (path !== '/ext' || !allowsExtension(req.headers.origin, req.socket.remoteAddress)) {
      return refuse('origin')
    }
    if (hasLiveConnection()) {
      return refuse('already_connected')
    }
    void isChromePeer(req.socket.remotePort ?? 0).then((chrome) => {
      if (!chrome) {
        return refuse('not_chrome')
      }
      if (hasLiveConnection() || socket.destroyed || server !== http) {
        return refuse('already_connected')
      }
      wss.handleUpgrade(req, socket, head, attach)
    })
  })
  return new Promise((resolve) => {
    http.once('error', (error: NodeJS.ErrnoException) => {
      const state: ListenState = error.code === 'EADDRINUSE' ? 'port_busy' : 'error'
      // Tried again every few seconds while the port is taken: said once, not each time.
      if (state !== lastListenState) {
        customLog(LOG, 'chrome ext listen failed', { state, code: error.code ?? null })
      }
      lastListenState = state
      resolve(state)
    })
    http.listen(EXT_PORT, HOST, () => {
      server = http
      lastListenState = 'listening'
      http.on('error', () => {})
      customLog(LOG, 'chrome ext listening', { port: EXT_PORT })
      resolve('listening')
    })
  })
}

/** Stops listening and drops the extension; waiting commands get no answer. */
export function closeExtensionLink(): void {
  const http = server
  server = null
  listening = null
  current?.close()
  current = null
  helloVersion = null
  lastListenState = null
  dropWaiting(null)
  http?.close()
  http?.closeAllConnections()
  customLog(LOG, 'chrome ext closed')
  changed()
}

/** Listens once; a busy port is tried again on the next call. */
export async function ensureExtensionLink(): Promise<ListenState> {
  if (server) {
    return 'listening'
  }
  listening ??= open()
  const state = await listening
  if (state !== 'listening') {
    listening = null
  }
  return state
}

export async function waitForExtension(ms: number, cancelled: () => boolean): Promise<boolean> {
  const deadline = Date.now() + ms
  while (!isExtensionConnected() && Date.now() < deadline && !cancelled()) {
    await new Promise((r) => setTimeout(r, 500))
  }
  return isExtensionConnected()
}

/** One command to the extension; null when none is connected or it does not answer in time. */
export function askExtension(message: ExtReply, timeoutMs = 8_000): Promise<ExtReply | null> {
  const ws = current
  if (!ws || ws.readyState !== 1) {
    return Promise.resolve(null)
  }
  const rid = randomUUID()
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      waiting.delete(rid)
      resolve(null)
    }, timeoutMs)
    const done = (reply: ExtReply | null): void => {
      clearTimeout(timer)
      waiting.delete(rid)
      resolve(reply)
    }
    waiting.set(rid, { ws, done })
    // A socket closing as the command goes out ends it at once.
    ws.send(JSON.stringify({ ...message, rid }), (error) => error && done(null))
  })
}
