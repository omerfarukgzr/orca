import { runProcess } from '@orca/process-host'
import { existsSync } from 'node:fs'
import { connect } from 'node:net'
import { homedir } from 'node:os'
import { join } from 'node:path'
import WebSocket from 'ws'
import { ProtoWriter, protoString, readProto, type ProtoField } from './proto'

// Port of Cave's ITermAPI (ITermAuth.swift, ITermAPIClient*.swift, APIMessages*.swift): only what Zoom needs.

const APP_NAME = 'Orca'
const REQUEST_TIMEOUT_MS = 5000

export class ITermError extends Error {
  constructor(
    readonly kind:
      | 'not-running'
      | 'socket-missing'
      | 'auth'
      | 'connect'
      | 'timeout'
      | 'server'
      | 'session-gone',
    message: string
  ) {
    super(message)
  }
}

export function itermSocketPath(): string {
  return join(homedir(), 'Library', 'Application Support', 'iTerm2', 'private', 'socket')
}

/** One-shot cookie via osascript, as the Python library does; never launches iTerm2. */
async function requestCredentials(): Promise<{ cookie: string; key: string }> {
  const script = `if application "iTerm2" is running then
  tell application "iTerm2" to request cookie and key for app named "${APP_NAME}"
else
  return "not-running"
end if`
  const result = await runProcess({
    program: '/usr/bin/osascript',
    args: ['-e', script],
    timeoutMs: 10_000
  }).catch((error: unknown) => {
    throw new ITermError('auth', error instanceof Error ? error.message : String(error))
  })
  if (result.timedOut) {
    throw new ITermError('auth', 'timed out (an automation prompt may be waiting)')
  }
  if (result.code !== 0) {
    throw new ITermError('auth', result.stderr.trim() || `osascript exit ${result.code}`)
  }
  const reply = result.stdout.trim()
  if (reply === 'not-running') {
    throw new ITermError('not-running', 'iTerm2 is not running')
  }
  const [cookie, key, extra] = reply.split(' ')
  if (!cookie || !key || extra !== undefined) {
    throw new ITermError('auth', `unexpected reply: ${reply}`)
  }
  return { cookie, key }
}

function rawBytes(raw: WebSocket.RawData): Uint8Array {
  if (Array.isArray(raw)) {
    return new Uint8Array(Buffer.concat(raw))
  }
  return new Uint8Array(raw)
}

function envelope(id: number, field: number, body: (w: ProtoWriter) => void): Uint8Array {
  return new ProtoWriter().int(1, id).message(field, body).bytes()
}

function statusOf(data: Uint8Array): number {
  return readProto(data).find((f) => f.field === 1)?.int ?? 0
}

function collectSessionIds(listResponse: Uint8Array): string[] {
  const ids: string[] = []
  const summaryId = (data: Uint8Array): void => {
    const id = readProto(data).find((f) => f.field === 1)
    if (id) {
      ids.push(protoString(id.data))
    }
  }
  const splitTree = (data: Uint8Array): void => {
    for (const link of readProto(data)) {
      if (link.field !== 2) {
        continue
      }
      for (const child of readProto(link.data)) {
        if (child.field === 1) {
          summaryId(child.data)
        } else if (child.field === 2) {
          splitTree(child.data)
        }
      }
    }
  }
  for (const top of readProto(listResponse)) {
    if (top.field === 2) {
      summaryId(top.data)
      continue
    }
    if (top.field !== 1) {
      continue
    }
    for (const window of readProto(top.data)) {
      if (window.field !== 1) {
        continue
      }
      for (const tab of readProto(window.data)) {
        if (tab.field === 3) {
          splitTree(tab.data)
        } else if (tab.field === 6) {
          summaryId(tab.data)
        } else if (tab.field === 12) {
          for (const pane of readProto(tab.data)) {
            if (pane.field === 1) {
              summaryId(pane.data)
            }
          }
        }
      }
    }
  }
  return ids
}

/** A connection for one Zoom pass; iTerm cookies are single-use, so each pass connects anew. */
export class ITermConnection {
  private nextId = 1
  private readonly pending = new Map<
    number,
    { resolve: (body: ProtoField) => void; reject: (error: Error) => void; timer: NodeJS.Timeout }
  >()

  private constructor(private readonly ws: WebSocket) {
    ws.on('message', (raw) => this.handle(rawBytes(raw)))
    ws.on('close', () => this.failAll(new ITermError('connect', 'iTerm2 API connection closed')))
  }

  static async open(): Promise<ITermConnection> {
    const socketPath = itermSocketPath()
    if (!existsSync(socketPath)) {
      throw new ITermError('socket-missing', `iTerm2 API socket missing at ${socketPath}`)
    }
    const { cookie, key } = await requestCredentials()
    const ws = new WebSocket('ws://localhost/', 'api.iterm2.com', {
      createConnection: () => connect(socketPath),
      headers: {
        origin: 'ws://localhost/',
        'x-iterm2-library-version': 'python 2.30',
        'x-iterm2-disable-auth-ui': 'true',
        'x-iterm2-cookie': cookie,
        'x-iterm2-key': key,
        'x-iterm2-advisory-name': APP_NAME
      }
    })
    await new Promise<void>((resolve, reject) => {
      ws.once('open', () => resolve())
      ws.once('unexpected-response', (_req, res) =>
        reject(new ITermError('connect', `iTerm2 API rejected the connection (${res.statusCode})`))
      )
      ws.once('error', (error) => reject(new ITermError('connect', error.message)))
    })
    return new ITermConnection(ws)
  }

  close(): void {
    this.ws.close()
  }

  private handle(bytes: Uint8Array): void {
    let id: number | undefined
    let body: ProtoField | undefined
    let error: string | undefined
    try {
      for (const f of readProto(bytes)) {
        if (f.field === 1) {
          id = f.int
        } else if (f.field === 2) {
          error = protoString(f.data)
        } else if (f.field >= 100) {
          body = f
        }
      }
    } catch {
      return
    }
    const waiter = id === undefined ? undefined : this.pending.get(id)
    if (!waiter || id === undefined) {
      return
    }
    this.pending.delete(id)
    clearTimeout(waiter.timer)
    if (error !== undefined || !body) {
      waiter.reject(new ITermError('server', error ?? 'empty response'))
    } else {
      waiter.resolve(body)
    }
  }

  private failAll(error: Error): void {
    for (const [id, waiter] of this.pending) {
      clearTimeout(waiter.timer)
      waiter.reject(error)
      this.pending.delete(id)
    }
  }

  private request(field: number, body: (w: ProtoWriter) => void): Promise<ProtoField> {
    const id = this.nextId++
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new ITermError('timeout', 'iTerm2 API request timed out'))
      }, REQUEST_TIMEOUT_MS)
      this.pending.set(id, { resolve, reject, timer })
      this.ws.send(envelope(id, field, body))
    })
  }

  async listSessionIds(): Promise<string[]> {
    const r = await this.request(106, () => {})
    return collectSessionIds(r.data)
  }

  /** The session's tty without /dev/, or null. */
  async tty(session: string): Promise<string | null> {
    const r = await this.request(115, (w) => w.string(1, session).string(3, 'tty'))
    const fields = readProto(r.data)
    if (statusOf(r.data) !== 0) {
      return null
    }
    const raw = fields.find((f) => f.field === 2)
    if (!raw) {
      return null
    }
    try {
      const value: unknown = JSON.parse(protoString(raw.data))
      return typeof value === 'string' && value ? value.replace(/^\/dev\//, '') : null
    } catch {
      return null
    }
  }

  /** A value of the session's own profile copy as iTerm's JSON text, null when unset. */
  async profileProperty(session: string, key: string): Promise<string | null> {
    const r = await this.request(110, (w) => w.string(1, session).string(2, key))
    const status = statusOf(r.data)
    if (status === 1) {
      throw new ITermError('session-gone', session)
    }
    for (const f of readProto(r.data)) {
      if (f.field !== 3) {
        continue
      }
      const pair = readProto(f.data)
      const k = pair.find((p) => p.field === 1)
      const v = pair.find((p) => p.field === 2)
      if (k && v && protoString(k.data) === key) {
        return protoString(v.data)
      }
    }
    return null
  }

  async setProfileProperty(session: string, key: string, json: string): Promise<void> {
    const r = await this.request(105, (w) =>
      w.string(1, session).message(5, (p) => p.string(1, key).string(2, json))
    )
    const status = statusOf(r.data)
    if (status === 1) {
      throw new ITermError('session-gone', session)
    }
    if (status !== 0) {
      throw new ITermError('server', `set_profile_property status ${status}`)
    }
  }
}
