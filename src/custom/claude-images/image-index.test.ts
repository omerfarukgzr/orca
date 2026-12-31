import { appendFile, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ImageIndex } from './image-index'

/** A PNG's signature and header are all the index reads. */
function png(width: number, height: number): string {
  const bytes = Buffer.alloc(33)
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  bytes.writeUInt32BE(13, 8)
  bytes.write('IHDR', 12)
  bytes.writeUInt32BE(width, 16)
  bytes.writeUInt32BE(height, 20)
  bytes.set([8, 6], 24)
  return bytes.toString('base64')
}
const block = (data: string) => ({
  type: 'image',
  source: { type: 'base64', media_type: 'image/png', data }
})
const line = (type: string, content: unknown): string =>
  `${JSON.stringify({ type, message: { role: 'user', content } })}\n`

describe('ImageIndex', () => {
  let folder: string
  let path: string
  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), 'claude-images-'))
    path = join(folder, 'chat.jsonl')
  })
  afterEach(() => rm(folder, { recursive: true, force: true }))

  it('lists the user’s and the tools’ pictures newest first, and reads each back', async () => {
    const [own, tool, hidden] = [png(10, 20), png(30, 40), png(50, 60)]
    await writeFile(
      path,
      line('user', [{ type: 'text', text: 'şu "base64" yazısı' }, block(own)]) +
        line('api-request-blob', [block(hidden)]) +
        line('user', [{ type: 'tool_result', content: [block(tool)] }])
    )
    const index = new ImageIndex(path)
    await index.refresh()
    const images = index.newestFirst()
    expect(images.map(({ width }) => width)).toEqual([30, 10])
    const read = await index.read(images[1]!.id)
    expect(read?.type).toBe('image/png')
    expect(Buffer.from(read!.bytes).toString('base64')).toBe(own)
    expect(await index.read('yok')).toBeNull()
  })

  it('reads on from where it stopped, and leaves a half-written line for later', async () => {
    await writeFile(path, line('user', [block(png(1, 2))]))
    const index = new ImageIndex(path)
    await index.refresh()
    const next = line('user', [block(png(3, 4))])
    await appendFile(path, next.slice(0, 80))
    await index.refresh()
    expect(index.newestFirst()).toHaveLength(1)
    await appendFile(path, next.slice(80))
    await index.refresh()
    expect(index.newestFirst().map(({ width }) => width)).toEqual([3, 1])
  })
})
