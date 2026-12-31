import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { open, stat } from 'node:fs/promises'
import { splitTranscriptStreamLines } from '../../main/native-chat/transcript-streaming/transcript-stream-lines'
import { readRasterImageDimensions } from '../../shared/file-preview/raster-image-dimensions'
import type { ClaudeImage, ClaudeImageBytes } from './types'

const READ_CHUNK_BYTES = 1024 * 1024

type IndexedImage = ClaudeImage & { offset: number; byteLength: number }
type RawImage = { type: string; data: string }

/** Where a transcript's pictures stand in the file; the pictures themselves stay on disk. */
export class ImageIndex {
  private readonly images = new Map<string, IndexedImage>()
  private offset = 0
  private reading: Promise<void> | null = null

  constructor(readonly path: string) {}

  /** Reads what Claude wrote since the last call. */
  refresh(): Promise<void> {
    this.reading ??= this.readNew().finally(() => {
      this.reading = null
    })
    return this.reading
  }

  newestFirst(): ClaudeImage[] {
    return [...this.images.values()]
      .toReversed()
      .map(({ id, width, height }) => ({ id, width, height }))
  }

  async read(id: string): Promise<ClaudeImageBytes | null> {
    const image = this.images.get(id)
    if (!image) {
      return null
    }
    const file = await open(this.path)
    try {
      const line = Buffer.alloc(image.byteLength)
      await file.read(line, 0, line.length, image.offset)
      const found = imagesOf(line.toString('utf8')).find(({ data }) => idOf(data) === id)
      return found
        ? { type: found.type, bytes: new Uint8Array(Buffer.from(found.data, 'base64')) }
        : null
    } finally {
      await file.close()
    }
  }

  private async readNew(): Promise<void> {
    const { size } = await stat(this.path)
    if (size < this.offset) {
      this.images.clear()
      this.offset = 0
    }
    if (size === this.offset) {
      return
    }
    const stream = createReadStream(this.path, {
      start: this.offset,
      highWaterMark: READ_CHUNK_BYTES
    })
    for await (const { line, byteLength, terminated } of splitTranscriptStreamLines(stream)) {
      // Claude is still writing this one; the next refresh reads it whole.
      if (!terminated) {
        break
      }
      for (const { data } of imagesOf(line)) {
        this.add(data, this.offset, byteLength)
      }
      this.offset += byteLength
    }
  }

  private add(data: string, offset: number, byteLength: number): void {
    const id = idOf(data)
    const size = readRasterImageDimensions(Buffer.from(data, 'base64'))
    if (size) {
      // Shown again: it counts as new.
      this.images.delete(id)
      this.images.set(id, { id, width: size.width, height: size.height, offset, byteLength })
    }
  }
}

function idOf(data: string): string {
  return createHash('sha1').update(data).digest('hex')
}

/** The pictures of one transcript line: the user's own, and the ones a tool answered with. */
export function imagesOf(line: string): RawImage[] {
  // Most lines hold none, and one with a picture is large; both are cheaper to tell apart unparsed.
  if (!line.includes('"base64"')) {
    return []
  }
  let entry: unknown
  try {
    entry = JSON.parse(line)
  } catch {
    return []
  }
  const { type, message }: { type?: unknown; message?: unknown } = Object(entry)
  return type === 'user' ? blocksOf(Object(message).content) : []
}

function blocksOf(content: unknown): RawImage[] {
  if (!Array.isArray(content)) {
    return []
  }
  return content.flatMap((block: unknown): RawImage[] => {
    const { type, source, content: inner } = Object(block)
    if (type === 'tool_result') {
      return blocksOf(inner)
    }
    const { type: encoding, media_type: mediaType, data } = Object(source)
    return type === 'image' &&
      encoding === 'base64' &&
      typeof mediaType === 'string' &&
      typeof data === 'string'
      ? [{ type: mediaType, data }]
      : []
  })
}
