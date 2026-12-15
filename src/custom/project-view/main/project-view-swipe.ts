import type { BrowserWindow } from 'electron'

/** Logi Options+ sends the mouse's back/forward buttons as the native swipe. The window's project view
 *  gets it first; true when it took the press, so Orca's own swipe handling stays out. */
export async function projectViewTakesSwipe(
  window: BrowserWindow,
  direction: 'back' | 'forward'
): Promise<boolean> {
  const script = `!window.dispatchEvent(new CustomEvent('orca-custom:project-view-history', { detail: '${direction}', cancelable: true }))`
  try {
    return (await window.webContents.executeJavaScript(script)) === true
  } catch {
    return false
  }
}
