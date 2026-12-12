import { nativeImage, type NativeImage } from 'electron'

// Cave's StatusMenu.icon(badge:) (cave/Sources/Cave/MenuBar/StatusMenu.swift), in points with origin bottom-left.
const SIDE = 18
const RING = { cx: 9.5, cy: 9, r: 6, width: 2.4, from: 45, to: 315 }
const DOT = { cx: 15.2, cy: 14.6, r: 3, gap: 1.6 }
const SAMPLES = 4

function onRing(x: number, y: number): boolean {
  const half = RING.width / 2
  const dx = x - RING.cx
  const dy = y - RING.cy
  const angle = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360
  if (angle >= RING.from && angle <= RING.to) {
    return Math.abs(Math.hypot(dx, dy) - RING.r) <= half
  }
  // Round caps at both ends of the open side.
  return [RING.from, RING.to].some((deg) => {
    const rad = (deg * Math.PI) / 180
    return (
      Math.hypot(x - (RING.cx + RING.r * Math.cos(rad)), y - (RING.cy + RING.r * Math.sin(rad))) <=
      half
    )
  })
}

function inside(x: number, y: number, r: number): boolean {
  return Math.hypot(x - DOT.cx, y - DOT.cy) <= r
}

function covered(x: number, y: number, badge: boolean): boolean {
  if (!badge) {
    return onRing(x, y)
  }
  if (inside(x, y, DOT.r)) {
    return true
  }
  return !inside(x, y, DOT.r + DOT.gap) && onRing(x, y)
}

/** Black glyph with antialiased alpha (premultiplied BGRA), for a template image. */
function draw(badge: boolean, scale: number): NativeImage {
  const size = SIDE * scale
  const bitmap = Buffer.alloc(size * size * 4)
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let hits = 0
      for (let i = 0; i < SAMPLES; i++) {
        for (let j = 0; j < SAMPLES; j++) {
          const x = (px + (i + 0.5) / SAMPLES) / scale
          const y = SIDE - (py + (j + 0.5) / SAMPLES) / scale
          if (covered(x, y, badge)) {
            hits++
          }
        }
      }
      bitmap[(py * size + px) * 4 + 3] = Math.round((255 * hits) / (SAMPLES * SAMPLES))
    }
  }
  return nativeImage.createFromBitmap(bitmap, { width: size, height: size })
}

const cache = new Map<boolean, NativeImage>()

/** Cave's monochrome "C" as a template (the menu bar tints it); with notices, Cave's same-colour dot top-right. */
export function menuBarImage(attention: boolean): NativeImage {
  const cached = cache.get(attention)
  if (cached) {
    return cached
  }
  const image = draw(attention, 1)
  image.addRepresentation({ scaleFactor: 2, dataURL: draw(attention, 2).toDataURL() })
  image.setTemplateImage(true)
  cache.set(attention, image)
  return image
}
