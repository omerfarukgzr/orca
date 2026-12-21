import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Where "Chrome'a ekle" points: an installed Orca's own userData copy; a dev Orca never writes there.

const electron = vi.hoisted(() => ({
  app: { isPackaged: true, getPath: () => '', getAppPath: () => '' }
}))
vi.mock('electron', () => electron)

let root: string
let userData: string
let resources: string

beforeEach(() => {
  vi.resetModules()
  root = mkdtempSync(join(tmpdir(), 'orca-bridge-path-'))
  userData = join(root, 'userData')
  resources = join(root, 'Resources')
  mkdirSync(userData)
  cpSync(join(__dirname, 'bridge-extension'), join(resources, 'orca-chrome-bridge'), {
    recursive: true
  })
  electron.app.getPath = () => userData
  electron.app.getAppPath = () => join(root, 'checkout')
  ;(process as { resourcesPath?: string }).resourcesPath = resources
  vi.stubEnv('ORCA_DEV_USER_DATA_PATH', '')
})

afterEach(() => {
  delete (process as { resourcesPath?: string }).resourcesPath
  vi.unstubAllEnvs()
  rmSync(root, { recursive: true, force: true })
})

describe('bridgeExtensionDir', () => {
  it('an installed Orca copies the bridge into userData and points Chrome there', async () => {
    electron.app.isPackaged = true
    const path = await import('./bridge-extension-path')
    expect(path.bridgeExtensionDir()).toBe(join(userData, 'chrome-bridge'))
    expect(await path.syncBridgeCopy()).toBeNull()
    expect(readdirSync(join(userData, 'chrome-bridge')).sort()).toEqual([
      'background.js',
      'manifest.json',
      'session.js'
    ])
    expect(path.bridgeCopyError()).toBeNull()
  })

  it('a failed copy is kept for the settings row', async () => {
    electron.app.isPackaged = true
    rmSync(resources, { recursive: true })
    const path = await import('./bridge-extension-path')
    expect(await path.syncBridgeCopy()).toMatch(/paketteki köprü klasörü yok/)
    expect(path.bridgeCopyError()).toMatch(/paketteki köprü klasörü yok/)
  })

  it('a dev Orca (not packaged) shows the checkout and writes nothing', async () => {
    electron.app.isPackaged = false
    const path = await import('./bridge-extension-path')
    expect(path.bridgeExtensionDir()).toBe(
      join(root, 'checkout', 'src', 'custom', 'claude-chrome', 'bridge-extension')
    )
    expect(await path.syncBridgeCopy()).toBeNull()
    expect(readdirSync(userData)).toEqual([])
  })

  it('a packaged Orca on a dev profile writes nothing either', async () => {
    electron.app.isPackaged = true
    vi.stubEnv('ORCA_DEV_USER_DATA_PATH', join(root, 'dev'))
    const path = await import('./bridge-extension-path')
    expect(path.bridgeExtensionDir()).toBe(join(resources, 'orca-chrome-bridge'))
    expect(await path.syncBridgeCopy()).toBeNull()
    expect(existsSync(join(userData, 'chrome-bridge'))).toBe(false)
  })
})
