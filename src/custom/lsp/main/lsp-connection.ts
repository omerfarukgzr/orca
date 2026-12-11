import type { ChildProcessWithoutNullStreams } from 'node:child_process'
import { spawnProcess } from '@orca/process-host'
import { isRecord } from './lsp-results'

type Pending = { resolve: (value: unknown) => void; reject: (error: Error) => void }

/** Minimal LSP JSON-RPC over stdio: Content-Length framing, requests, notifications and server requests. */
export class LspConnection {
  private readonly child: ChildProcessWithoutNullStreams
  private buffer = Buffer.alloc(0)
  private nextId = 1
  private readonly pending = new Map<number, Pending>()
  private readonly notificationHandlers = new Map<string, (params: unknown) => void>()
  exited = false

  constructor(command: string, args: string[], cwd: string, env: NodeJS.ProcessEnv) {
    this.child = spawnProcess({ program: command, args, cwd, env, stdio: 'pipe' })
    this.child.stdin.on('error', () => {})
    this.child.stdout.on('data', (chunk: Buffer) => this.onData(chunk))
    this.child.stderr.on('data', () => {})
    const fail = (): void => {
      this.exited = true
      for (const pending of this.pending.values()) {
        pending.reject(new Error('language server exited'))
      }
      this.pending.clear()
    }
    this.child.on('exit', fail)
    this.child.on('error', fail)
  }

  onNotification(method: string, handler: (params: unknown) => void): void {
    this.notificationHandlers.set(method, handler)
  }

  request(method: string, params: unknown, timeoutMs = 15000): Promise<unknown> {
    if (this.exited) {
      return Promise.reject(new Error('language server exited'))
    }
    const id = this.nextId++
    return new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error('timeout'))
      }, timeoutMs)
      this.pending.set(id, {
        resolve: (value) => {
          clearTimeout(timer)
          resolve(value)
        },
        reject: (error) => {
          clearTimeout(timer)
          reject(error)
        }
      })
      this.send({ jsonrpc: '2.0', id, method, params })
    })
  }

  notify(method: string, params: unknown): void {
    if (!this.exited) {
      this.send({ jsonrpc: '2.0', method, params })
    }
  }

  dispose(): void {
    if (this.exited) {
      return
    }
    this.request('shutdown', null, 2000)
      .catch(() => {})
      .finally(() => {
        this.notify('exit', null)
        setTimeout(() => this.child.kill(), 1000)
      })
  }

  private send(message: unknown): void {
    const body = Buffer.from(JSON.stringify(message), 'utf8')
    this.child.stdin.write(`Content-Length: ${body.length}\r\n\r\n`)
    this.child.stdin.write(body)
  }

  private onData(chunk: Buffer): void {
    this.buffer = Buffer.concat([this.buffer, chunk])
    for (;;) {
      const headerEnd = this.buffer.indexOf('\r\n\r\n')
      if (headerEnd === -1) {
        return
      }
      const match = /Content-Length: (\d+)/i.exec(this.buffer.subarray(0, headerEnd).toString())
      if (!match) {
        this.buffer = this.buffer.subarray(headerEnd + 4)
        continue
      }
      const length = Number(match[1])
      const start = headerEnd + 4
      if (this.buffer.length < start + length) {
        return
      }
      const body = this.buffer.subarray(start, start + length).toString('utf8')
      this.buffer = this.buffer.subarray(start + length)
      try {
        this.dispatch(JSON.parse(body))
      } catch {
        // Ignore malformed frames.
      }
    }
  }

  private dispatch(message: unknown): void {
    if (!isRecord(message)) {
      return
    }
    if (typeof message.method === 'string' && message.id !== undefined) {
      this.send({
        jsonrpc: '2.0',
        id: message.id,
        result: serverRequestResult(message.method, message.params)
      })
      return
    }
    if (typeof message.method === 'string') {
      this.notificationHandlers.get(message.method)?.(message.params)
      return
    }
    const { id, error } = message
    const pending = typeof id === 'number' ? this.pending.get(id) : undefined
    if (typeof id !== 'number' || !pending) {
      return
    }
    this.pending.delete(id)
    if (isRecord(error)) {
      pending.reject(new Error(String(error.message)))
    } else {
      pending.resolve(message.result)
    }
  }
}

function serverRequestResult(method: string, params: unknown): unknown {
  if (method === 'workspace/configuration') {
    const items = isRecord(params) && Array.isArray(params.items) ? params.items : []
    return items.map(() => null)
  }
  return null
}
