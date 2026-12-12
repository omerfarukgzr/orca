import { nativeImage, type NativeImage } from 'electron'
import { createMacMenuBarImage, stampMacDevBadge } from '../../main/tray/mac-menu-bar-image'

// Orca's own glyph, drawn at Cave's menu bar size with Cave's badge (cave/Sources/Cave/MenuBar/StatusMenu.swift).
// Points; origin top-left.
const HEIGHT = 18
const GLYPH_HEIGHT = 16
const DOT = { insetRight: 2.8, top: 3.4, r: 3, gap: 1.6 }
const SAMPLES = 4

function dotCoverage(px: number, py: number, scale: number, cx: number, r: number): number {
  let hits = 0
  for (let i = 0; i < SAMPLES; i++) {
    for (let j = 0; j < SAMPLES; j++) {
      const x = (px + (i + 0.5) / SAMPLES) / scale
      const y = (py + (j + 0.5) / SAMPLES) / scale
      if (Math.hypot(x - cx, y - DOT.top) <= r) {
        hits++
      }
    }
  }
  return hits / (SAMPLES * SAMPLES)
}

/** Template-black glyph scaled up and centred; with a badge, a same-colour dot cut into its top-right corner. */
function draw(base: NativeImage, badge: boolean, scale: number): NativeImage {
  const src = base.getSize()
  const glyphW = Math.round((src.width * GLYPH_HEIGHT) / src.height)
  const width = glyphW + 2
  const w = width * scale
  const h = HEIGHT * scale
  const retina = base.toBitmap({ scaleFactor: 2 })
  const source = nativeImage.createFromBitmap(retina, {
    width: src.width * 2,
    height: src.height * 2
  })
  const glyph = source
    .resize({ width: glyphW * scale, height: GLYPH_HEIGHT * scale, quality: 'best' })
    .toBitmap()
  const gw = glyphW * scale
  const offX = Math.round(((width - glyphW) / 2) * scale)
  const offY = Math.round(((HEIGHT - GLYPH_HEIGHT) / 2) * scale)
  const bitmap = Buffer.alloc(w * h * 4)
  const cx = width - DOT.insetRight
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const gx = x - offX
      const gy = y - offY
      let alpha =
        gx >= 0 && gy >= 0 && gx < gw && gy < GLYPH_HEIGHT * scale
          ? glyph[(gy * gw + gx) * 4 + 3]
          : 0
      if (badge) {
        const keep = 1 - dotCoverage(x, y, scale, cx, DOT.r + DOT.gap)
        const dot = dotCoverage(x, y, scale, cx, DOT.r)
        alpha = 255 * dot + alpha * keep * (1 - dot)
      }
      bitmap[(y * w + x) * 4 + 3] = Math.round(alpha)
    }
  }
  return nativeImage.createFromBitmap(bitmap, { width: w, height: h })
}

const cache = new Map<string, NativeImage>()

/** Orca's monochrome glyph as a template (the menu bar tints it); with notices, Cave's same-colour dot top-right. */
export function menuBarImage(attention: boolean, dev = false): NativeImage {
  const key = `${attention}:${dev}`
  const cached = cache.get(key)
  if (cached) {
    return cached
  }
  const plain = createMacMenuBarImage() ?? nativeImage.createEmpty()
  if (plain.isEmpty()) {
    return plain
  }
  const base = dev ? stampMacDevBadge(plain) : plain
  const image = draw(base, attention, 1)
  image.addRepresentation({ scaleFactor: 2, dataURL: draw(base, attention, 2).toDataURL() })
  image.setTemplateImage(true)
  cache.set(key, image)
  return image
}
