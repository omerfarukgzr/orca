import { difference, likely, sameShape, surest, type Pixels } from './picture-match'
import type { ClaudeImage, ClaudeImageSession } from './types'

/** Enough to tell most pictures apart; look-alikes are compared at the thumbnail's own size. */
const ROUGH = { width: 32, height: 32 }
const FINE_MAX_EDGE = 1200
const READS_AT_ONCE = 6

const roughById = new Map<string, Promise<Pixels | null>>()

/** The conversation's picture a thumbnail shows, whole; null when none matches beyond doubt. */
export async function findPicture(
  session: ClaudeImageSession,
  thumbnail: Blob
): Promise<Blob | null> {
  const [shown, listed] = await Promise.all([
    createImageBitmap(thumbnail),
    window.orcaClaudeImages?.list(session) ?? []
  ])
  const candidates = listed.filter((image) => sameShape(image, shown))
  const rough = pixelsOf(shown, ROUGH)
  const drawn = await inBatches(candidates, (image) => {
    const kept = roughById.get(image.id) ?? readPixels(session, image, ROUGH)
    roughById.set(image.id, kept)
    return kept
  })
  const near = likely(
    candidates.map((picture, at) => {
      const pixels = drawn[at]
      return { picture, difference: pixels ? difference(rough, pixels) : Infinity }
    })
  )
  let found: ClaudeImage | null = near[0] ?? null
  if (near.length > 1) {
    const scale = Math.min(1, FINE_MAX_EDGE / Math.max(shown.width, shown.height))
    const size = {
      width: Math.round(shown.width * scale),
      height: Math.round(shown.height * scale)
    }
    const pixels = await inBatches(near, (image) => readPixels(session, image, size))
    found = surest(
      pixelsOf(shown, size),
      near.flatMap((picture, at) => {
        const drawn = pixels[at]
        return drawn ? [{ picture, pixels: drawn }] : []
      })
    )
  }
  shown.close()
  return found ? readPicture(session, found) : null
}

async function inBatches<T>(
  images: readonly ClaudeImage[],
  read: (image: ClaudeImage) => Promise<T>
): Promise<T[]> {
  const results: T[] = []
  for (let at = 0; at < images.length; at += READS_AT_ONCE) {
    results.push(...(await Promise.all(images.slice(at, at + READS_AT_ONCE).map(read))))
  }
  return results
}

async function readPicture(session: ClaudeImageSession, { id }: ClaudeImage): Promise<Blob | null> {
  const read = await window.orcaClaudeImages?.read(session, id)
  return read ? new Blob([read.bytes], { type: read.type }) : null
}

async function readPixels(
  session: ClaudeImageSession,
  image: ClaudeImage,
  size: { width: number; height: number }
): Promise<Pixels | null> {
  try {
    const picture = await readPicture(session, image)
    const bitmap = picture && (await createImageBitmap(picture))
    if (!bitmap) {
      return null
    }
    const pixels = pixelsOf(bitmap, size)
    bitmap.close()
    return pixels
  } catch {
    // A picture this window cannot decode is not the one on screen.
    return null
  }
}

function pixelsOf(
  bitmap: ImageBitmap,
  { width, height }: { width: number; height: number }
): Pixels {
  const context = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })
  if (!context) {
    return { width, height, data: new Uint8ClampedArray() }
  }
  context.imageSmoothingQuality = 'high'
  context.drawImage(bitmap, 0, 0, width, height)
  return context.getImageData(0, 0, width, height)
}
