// Saved window bounds can straddle two displays (seen: -771,186 2560x770 with a 2560-wide monitor at 0,0 and
// a 1280-wide laptop screen to its left, left over from an unmaximize mid-resize). Upstream only rejects
// bounds with no visible area, so such a rect is reused as is; macOS then settles the window, and its
// maximize, on the laptop screen while the user looks at the monitor. Fitting the rect inside the one
// display it mostly covers keeps the window, and its maximize, where it was.
import { screen } from 'electron'
import { isCustomFeatureEnabled } from './features'
import { customLog } from './event-log/custom-log'

export type Rect = { x: number; y: number; width: number; height: number }

function overlapArea(a: Rect, b: Rect): number {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)
  return w > 0 && h > 0 ? w * h : 0
}

/** The rect moved (and shrunk only if it must) into the work area it overlaps most; unchanged if it already fits. */
export function fitRectToOneDisplay(rect: Rect, workAreas: Rect[]): Rect {
  let best: Rect | undefined
  let bestArea = 0
  for (const wa of workAreas) {
    const area = overlapArea(rect, wa)
    if (area > bestArea) {
      best = wa
      bestArea = area
    }
  }
  if (!best) {
    return rect
  }
  const width = Math.min(rect.width, best.width)
  const height = Math.min(rect.height, best.height)
  const x = Math.min(Math.max(rect.x, best.x), best.x + best.width - width)
  const y = Math.min(Math.max(rect.y, best.y), best.y + best.height - height)
  return { x, y, width, height }
}

/** Saved bounds fitted to one display before the main window is created; as is when the feature is off. */
export function restoreBoundsOnOneDisplay<T extends Rect | undefined>(saved: T): T {
  if (!saved || !isCustomFeatureEnabled('window-current-space')) {
    return saved
  }
  let workAreas: Rect[]
  try {
    workAreas = screen.getAllDisplays().map((display) => display.workArea)
  } catch {
    return saved
  }
  const fitted = fitRectToOneDisplay(saved, workAreas)
  const same =
    fitted.x === saved.x &&
    fitted.y === saved.y &&
    fitted.width === saved.width &&
    fitted.height === saved.height
  if (!same) {
    customLog('window-current-space', 'saved bounds fitted to one display', {
      saved: `${saved.x},${saved.y} ${saved.width}x${saved.height}`,
      fitted: `${fitted.x},${fitted.y} ${fitted.width}x${fitted.height}`
    })
  }
  return (same ? saved : { ...saved, ...fitted }) as T
}
