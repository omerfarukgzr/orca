import { app } from 'electron'
import { join } from 'node:path'
import { syncBridgeExtension } from './bridge-extension-sync'

/** The bridge's folder name in Orca.app's Resources (config/electron-builder.config.cjs, mac extraResources). */
export const BRIDGE_RESOURCE_DIR = 'orca-chrome-bridge'
/** The folder Chrome loads the bridge from, under Orca's userData: it outlives every Orca install. */
export const BRIDGE_INSTALL_DIR = 'chrome-bridge'

/** Only the installed Orca keeps a copy: a dev Orca never writes into the real user's folder. */
function keepsCopy(): boolean {
  return app.isPackaged && !process.env.ORCA_DEV_USER_DATA_PATH
}

function packagedBridgeDir(): string {
  return app.isPackaged
    ? join(process.resourcesPath, BRIDGE_RESOURCE_DIR)
    : join(app.getAppPath(), 'src', 'custom', 'claude-chrome', 'bridge-extension')
}

/** Where the "Chrome'a ekle" step points Chrome: the userData copy for an installed Orca, the
 *  checkout for a dev Orca. The one place that knows. */
export function bridgeExtensionDir(): string {
  return keepsCopy() ? join(app.getPath('userData'), BRIDGE_INSTALL_DIR) : packagedBridgeDir()
}

let copyError: string | null = null
let running: Promise<string | null> | null = null

/** Brings the userData copy up to the bridge in this Orca.app; the error, or null. Runs at launch and
 *  again when the user asks to add the bridge, never twice at once. */
export function syncBridgeCopy(): Promise<string | null> {
  if (!keepsCopy()) {
    return Promise.resolve(null)
  }
  running ??= syncBridgeExtension(packagedBridgeDir(), bridgeExtensionDir())
    .then((result) => {
      copyError = result.ok ? null : result.error
      return copyError
    })
    .finally(() => {
      running = null
    })
  return running
}

/** The last copy's error, for the settings row. */
export function bridgeCopyError(): string | null {
  return copyError
}
