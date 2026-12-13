// Where a window is, for "Orca opened somewhere I could not find it": bounds, which display holds it,
// which display the pointer is on, and the macOS flags that decide its Space. Main process only.
import { app, screen, type BrowserWindow } from 'electron'
import { logEvent } from './custom-log'

/** How long after a window is shown its position is sampled, and how often. */
const WATCH_MS = 15_000
const SAMPLE_MS = 200

function displayLabel(id: number): string {
  const display = screen.getAllDisplays().find((candidate) => candidate.id === id)
  if (!display) {
    return String(id)
  }
  const { x, y, width, height } = display.bounds
  return `${id}${display.internal ? ' internal' : ''} ${width}x${height}@${x},${y}`
}

/** One snapshot of a window's place; small enough to put on every window line. */
export function windowPlace(win: BrowserWindow): Record<string, unknown> {
  if (win.isDestroyed()) {
    return { destroyed: true }
  }
  const b = win.getBounds()
  const cursor = screen.getCursorScreenPoint()
  return {
    bounds: `${b.x},${b.y} ${b.width}x${b.height}`,
    display: displayLabel(screen.getDisplayMatching(b).id),
    cursorDisplay: displayLabel(screen.getDisplayNearestPoint(cursor).id),
    visible: win.isVisible(),
    focused: win.isFocused(),
    minimized: win.isMinimized(),
    fullScreen: win.isFullScreen(),
    allSpaces: process.platform === 'darwin' ? win.isVisibleOnAllWorkspaces() : undefined
  }
}

/** After a show, writes a `place-changed` line whenever the snapshot differs, for WATCH_MS. */
function watchAfterShow(win: BrowserWindow, id: number): void {
  const started = Date.now()
  let last = JSON.stringify(windowPlace(win))
  const timer = setInterval(() => {
    if (win.isDestroyed() || Date.now() - started > WATCH_MS) {
      clearInterval(timer)
      return
    }
    const place = windowPlace(win)
    const now = JSON.stringify(place)
    if (now !== last) {
      last = now
      logEvent('window', 'place-changed', { win: id, afterMs: Date.now() - started, ...place })
    }
  }, SAMPLE_MS)
}

let appFollowed = false

/** Window lifecycle lines with the window's place on each; app activation lines once per process. */
export function followWindowPlace(win: BrowserWindow): void {
  const id = win.id
  const line = (event: string) => () => logEvent('window', event, { win: id, ...windowPlace(win) })
  win.on('focus', line('focused'))
  win.on('blur', line('blurred'))
  win.on('show', () => {
    logEvent('window', 'shown', { win: id, ...windowPlace(win) })
    watchAfterShow(win, id)
  })
  win.on('hide', line('hidden'))
  win.on('minimize', line('minimized'))
  win.on('restore', line('restored'))
  win.on('moved', line('moved'))
  win.on('enter-full-screen', line('full-screen-entered'))
  win.on('leave-full-screen', line('full-screen-left'))
  if (appFollowed) {
    return
  }
  appFollowed = true
  app.on('did-become-active', () => logEvent('window', 'app-active'))
  app.on('did-resign-active', () => logEvent('window', 'app-inactive'))
  app.on('activate', (_event, hasVisibleWindows) =>
    logEvent('window', 'app-activate', { hasVisibleWindows })
  )
  screen.on('display-added', (_event, display) =>
    logEvent('window', 'display-added', { display: display.id })
  )
  screen.on('display-removed', (_event, display) =>
    logEvent('window', 'display-removed', { display: display.id })
  )
}
