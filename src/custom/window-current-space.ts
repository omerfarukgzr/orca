// macOS puts a reopened window on whichever Space it last lived on, often another display's desktop
// (seen after a relaunch for a new build). Making the window visible on every Space for the moment it
// is shown pins it to the Space the user is looking at; the flag is dropped again right after.
import type { BrowserWindow } from 'electron'
import { isCustomFeatureEnabled } from './features'
import { customLog } from './event-log/custom-log'
import { windowPlace } from './event-log/window-geometry'

const RELEASE_AFTER_MS = 300

/** Runs `show` with the window pulled to the current Space; just `show` when the feature is off. */
export function showOnCurrentSpace(
  win: BrowserWindow,
  show: () => void,
  opts: { fullScreen: boolean }
): void {
  // A fullscreen restore makes its own Space; an all-Spaces window cannot take one.
  if (
    process.platform !== 'darwin' ||
    opts.fullScreen ||
    !isCustomFeatureEnabled('window-current-space')
  ) {
    show()
    return
  }
  // Without skipTransformProcessType Electron hides the Dock icon and the menu bar (see menubar/panel-window.ts).
  customLog('window-current-space', 'pin before show', { windowId: win.id, ...windowPlace(win) })
  win.setVisibleOnAllWorkspaces(true, {
    visibleOnFullScreen: false,
    skipTransformProcessType: true
  })
  show()
  customLog('window-current-space', 'window shown on current space', {
    windowId: win.id,
    ...windowPlace(win)
  })
  setTimeout(() => {
    if (!win.isDestroyed()) {
      win.setVisibleOnAllWorkspaces(false, { skipTransformProcessType: true })
      customLog('window-current-space', 'pin released', { windowId: win.id, ...windowPlace(win) })
    }
  }, RELEASE_AFTER_MS)
}
