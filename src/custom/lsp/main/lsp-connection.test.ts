import { describe, expect, it } from 'vitest'
import { LspConnection } from './lsp-connection'

// Fake server: answers each request with its params echoed, writing the frame in split, byte-level chunks,
// and asks the client a workspace/configuration question first.
const SERVER = `
let buf = Buffer.alloc(0)
let queue = Promise.resolve()
const pause = () => new Promise((resolve) => setTimeout(resolve, 5))
const write = (msg) => {
  const body = Buffer.from(JSON.stringify(msg), 'utf8')
  const frame = Buffer.concat([Buffer.from('Content-Length: ' + body.length + '\\r\\n\\r\\n'), body])
  // Cut inside the header and inside a multibyte character's bytes.
  const multibyte = frame.findIndex((byte) => byte >= 0x80)
  const cuts = [0, 7, multibyte > 7 ? multibyte + 1 : 8, frame.length]
  queue = queue.then(async () => {
    for (let i = 1; i < cuts.length; i++) {
      process.stdout.write(frame.subarray(cuts[i - 1], cuts[i]))
      await pause()
    }
  })
}
process.stdin.on('data', (chunk) => {
  buf = Buffer.concat([buf, chunk])
  for (;;) {
    const end = buf.indexOf('\\r\\n\\r\\n')
    if (end < 0) return
    const len = Number(/Content-Length: (\\d+)/.exec(buf.subarray(0, end).toString())[1])
    if (buf.length < end + 4 + len) return
    const msg = JSON.parse(buf.subarray(end + 4, end + 4 + len).toString('utf8'))
    buf = buf.subarray(end + 4 + len)
    if (msg.method === 'echo') {
      write({ jsonrpc: '2.0', id: 900, method: 'workspace/configuration', params: { items: [{}, {}] } })
      write({ jsonrpc: '2.0', id: msg.id, result: msg.params })
    } else if (msg.id === 900) {
      write({ jsonrpc: '2.0', method: 'seen', params: msg.result })
    }
  }
})
`

describe('LspConnection', () => {
  it('round-trips multibyte payloads across split frames and answers server requests', async () => {
    const connection = new LspConnection(
      process.execPath,
      ['-e', SERVER],
      process.cwd(),
      process.env
    )
    const seen = new Promise((resolve) => connection.onNotification('seen', resolve))
    const params = { text: 'ğüşıöç — 日本語 🙂', n: 1 }
    await expect(connection.request('echo', params, 5000)).resolves.toEqual(params)
    await expect(seen).resolves.toEqual([null, null])
    connection.dispose()
  })
})
