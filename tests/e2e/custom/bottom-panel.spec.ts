// Fork: a plugin panel hidden from the right sidebar opens under the terminal, not beside it.
import { expect } from '@stablyai/playwright-test'
import type { PluginHostListEntry } from '../../../src/shared/plugins/plugin-list-entry'
import { PLUGIN_VIEW_REQUEST_CHANNEL } from '../../../src/shared/plugins/view/plugin-view-protocol'
import { test } from '../desktop/electron-fixtures/orca-app'
import { waitForActiveTerminalManager } from '../terminal/layout/terminal-pane-operations'
import { waitForActiveWorktree, waitForSessionReady } from '../desktop/renderer-probes/store'

const TAB_KEY = 'plugin:e2e.log/log'
const PLUGIN: PluginHostListEntry = {
  pluginKey: 'e2e.log',
  consentFingerprint: null,
  name: 'log',
  version: '1.0.0',
  publisher: 'e2e',
  status: 'running',
  needsReconsent: false,
  isDev: false,
  official: false,
  bundled: false,
  capabilities: [],
  panels: [{ id: 'log', title: 'Log', tabKey: TAB_KEY }],
  commands: [],
  hasWorker: false,
  restarts: 0
}

test('a hidden plugin panel opens across the bottom of the terminal area', async ({
  electronApp,
  orcaPage: page
}) => {
  await waitForSessionReady(page)
  await waitForActiveWorktree(page)
  await waitForActiveTerminalManager(page)
  await page.evaluate(
    (tabKey) => window.__store!.setState({ activityBarHidden: [tabKey], rightSidebarOpen: true }),
    TAB_KEY
  )
  const openPanel = (): Promise<void> =>
    electronApp.evaluate(
      ({ BrowserWindow, ipcMain }, { channel, plugin }) => {
        ipcMain.removeHandler('plugins:list')
        ipcMain.handle('plugins:list', () => [plugin])
        BrowserWindow.getAllWindows()[0].webContents.send(channel, {
          requestId: 'e2e',
          kind: 'open-panel',
          pluginKey: 'e2e.log',
          panelId: 'log'
        })
      },
      { channel: PLUGIN_VIEW_REQUEST_CHANNEL, plugin: PLUGIN }
    )
  await openPanel()
  const panel = page.locator('[data-custom-bottom-panel]')
  await expect(panel).toBeVisible()
  await page.screenshot({ path: test.info().outputPath('bottom-panel.png') })
  const panelBox = (await panel.boundingBox())!
  const pageBox = (await page.locator('[data-app-page-column]').boundingBox())!
  expect(Math.abs(panelBox.x - pageBox.x)).toBeLessThan(2)
  expect(Math.abs(panelBox.width - pageBox.width)).toBeLessThan(2)
  expect(panelBox.y).toBeGreaterThanOrEqual(pageBox.y + pageBox.height - 1)
  // The same button closes it again.
  await openPanel()
  await expect(panel).toHaveCount(0)
})
