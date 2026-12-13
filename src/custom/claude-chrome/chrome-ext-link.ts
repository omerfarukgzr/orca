import { randomUUID } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import { WebSocketServer, type WebSocket } from 'ws'
import { customLog } from '../event-log/custom-log'
import { isChromePeer } from './chrome-peer-check'
import { allowsExtension } from './chrome-switch-plan'

// The Cave Chrome extension still runs in Chrome and dials `ws://127.0.0.1:5200/ext` every 30 s
// (Cave's ExtensionLink, D-remote-8). Orca answers on that address with the claude.ai session commands
// only. A loopback peer with the extension's Origin, owned by a Google-signed process, is accepted;
// while a connection is alive (the extension pings every 20 s) a second one is refused.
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
const waiting = new Map<string, (reply: ExtReply | null) => void>()
const helloListeners = new Set<() => void>()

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
  old?.close()
  customLog(LOG, 'chrome ext connected')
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
      const done = waiting.get(m.rid)
      waiting.delete(m.rid)
      done?.(m)
    } else if (m.type === 'hello') {
      customLog(LOG, 'chrome ext hello', {
        version: typeof m.version === 'string' ? m.version : null
      })
      for (const listener of helloListeners) {
        listener()
      }
    }
    // Tab reports and the live view's messages are Cave's; Orca ignores them.
  })
  ws.on('close', () => {
    if (current === ws) {
      current = null
      customLog(LOG, 'chrome ext disconnected')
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
      customLog(LOG, 'chrome ext listen failed', { state, code: error.code ?? null })
      resolve(state)
    })
    http.listen(EXT_PORT, HOST, () => {
      server = http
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
  for (const [rid, done] of waiting) {
    waiting.delete(rid)
    done(null)
  }
  http?.close()
  http?.closeAllConnections()
  customLog(LOG, 'chrome ext closed')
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
    waiting.set(rid, (reply) => {
      clearTimeout(timer)
      resolve(reply)
    })
    ws.send(JSON.stringify({ ...message, rid }))
  })
}
