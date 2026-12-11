import { app } from 'electron'
import { isProjectViewEnabled, isSwapChord } from '../project-view-model'

const SWAP_SCRIPT = "window.dispatchEvent(new CustomEvent('orca-custom:project-view-swap'))"

let installed = false

/** ⌥Tab never reaches page JS on macOS (Chromium takes it for focus traversal), and a focused
 *  browser page keeps it from the app window; catch it natively and hand it to the app renderer. */
export function installProjectViewGuestKeys(getSettings: () => object): void {
  if (installed) {
    return
  }
  installed = true
  app.on('web-contents-created', (_event, contents) => {
    const type = contents.getType()
    if (type !== 'webview' && type !== 'window') {
      return
    }
    contents.on('before-input-event', (event, input) => {
      if (
        (input.type !== 'keyDown' && input.type !== 'keyUp') ||
        !isSwapChord({
          key: input.key,
          altKey: input.alt,
          metaKey: input.meta,
          ctrlKey: input.control,
          shiftKey: input.shift
        }) ||
        !isProjectViewEnabled(getSettings())
      ) {
        return
      }
      const host = type === 'webview' ? contents.hostWebContents : contents
      if (!host || host.isDestroyed()) {
        return
      }
      event.preventDefault()
      if (input.type === 'keyUp') {
        return
      }
      void host.executeJavaScript(SWAP_SCRIPT).catch(() => {})
    })
  })
}
