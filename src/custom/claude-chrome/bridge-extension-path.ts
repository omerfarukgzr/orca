import { app } from 'electron'
import { join } from 'node:path'

/** The bridge's folder name in Orca.app's Resources (config/electron-builder.config.cjs, mac extraResources). */
export const BRIDGE_RESOURCE_DIR = 'orca-chrome-bridge'

/** Where Orca's Chrome bridge extension is on disk: in the installed app's Resources, or in the
 *  checkout for a dev Orca. The one place that knows; the "Chrome'a ekle" step shows this folder. */
export function bridgeExtensionDir(): string {
  return app.isPackaged
    ? join(process.resourcesPath, BRIDGE_RESOURCE_DIR)
    : join(app.getAppPath(), 'src', 'custom', 'claude-chrome', 'bridge-extension')
}
