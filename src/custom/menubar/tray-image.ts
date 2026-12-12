import { nativeImage, nativeTheme, type NativeImage } from 'electron'
import { tintTrayTemplateForAttention } from '../../main/tray/tray-attention-icon'

// Renderer attention amber-500.
const DOT_RGB = { r: 0xf5, g: 0x9e, b: 0x0b }
// In points; scaled per representation. The gap is cut out of the glyph instead of a white halo.
const DOT_RADIUS = 1.75
const DOT_GAP = 0.8
const DOT_INSET_RIGHT = 2

function circleCoverage(x: number, y: number, cx: number, cy: number, r: number): number {
  let hits = 0
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      const dx = x + (i + 0.5) / 4 - cx
      const dy = y + (j + 0.5) / 4 - cy
      if (dx * dx + dy * dy <= r * r) {
        hits++
      }
    }
  }
  return hits / 16
}

/** Small amber dot top-right with a transparent gap cut into the glyph; bitmap is premultiplied BGRA. */
function withNoticeDot(glyph: NativeImage, scale: number): NativeImage {
  const { width, height } = glyph.getSize()
  const bitmap = Buffer.from(glyph.toBitmap())
  const r = DOT_RADIUS * scale
  const cx = width - DOT_INSET_RIGHT * scale
  const cy = r
  const reach = Math.ceil(r + DOT_GAP * scale + 1)
  for (let y = Math.max(0, Math.floor(cy - reach)); y < Math.min(height, cy + reach); y++) {
    for (let x = Math.max(0, Math.floor(cx - reach)); x < Math.min(width, cx + reach); x++) {
      const keep = 1 - circleCoverage(x, y, cx, cy, r + DOT_GAP * scale)
      const dot = circleCoverage(x, y, cx, cy, r)
      const o = (y * width + x) * 4
      bitmap[o] = Math.round(DOT_RGB.b * dot + bitmap[o] * keep * (1 - dot))
      bitmap[o + 1] = Math.round(DOT_RGB.g * dot + bitmap[o + 1] * keep * (1 - dot))
      bitmap[o + 2] = Math.round(DOT_RGB.r * dot + bitmap[o + 2] * keep * (1 - dot))
      bitmap[o + 3] = Math.round(255 * dot + bitmap[o + 3] * keep * (1 - dot))
    }
  }
  return nativeImage.createFromBitmap(bitmap, { width, height })
}

/** Template icon normally; with notices, a glyph in the menu bar's color plus a small amber dot. */
export function menuBarImage(base: NativeImage, attention: boolean): NativeImage {
  if (!attention) {
    base.setTemplateImage(true)
    return base
  }
  try {
    const light = nativeTheme.shouldUseDarkColors
    const image = withNoticeDot(tintTrayTemplateForAttention(base, light), 1)
    if (base.getScaleFactors().includes(2)) {
      const retina = withNoticeDot(tintTrayTemplateForAttention(base, light, 2), 2)
      image.addRepresentation({ scaleFactor: 2, dataURL: retina.toDataURL() })
    }
    image.setTemplateImage(false)
    return image
  } catch (error) {
    console.warn('[custom-menubar] attention icon failed; showing plain icon', error)
    base.setTemplateImage(true)
    return base
  }
}
