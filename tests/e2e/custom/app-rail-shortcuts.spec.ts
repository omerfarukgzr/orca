// Fork: a Settings section pinned to the rail shows up once the lazy Settings list loads, and opens it.
import { expect } from '@stablyai/playwright-test'
import { test } from '../desktop/electron-fixtures/orca-app'
import { waitForActiveWorktree, waitForSessionReady } from '../desktop/renderer-probes/store'

test('a pinned Settings section shows on the rail and opens its page', async ({
  orcaPage: page
}) => {
  await waitForSessionReady(page)
  await waitForActiveWorktree(page)
  await page.evaluate(() =>
    window.__store!.getState().updateSettings({
      experimentalAppRail: true,
      customRailSettingsShortcuts: ['appearance', 'terminal']
    } as never)
  )
  const pins = page.locator('[data-settings-shortcut]')
  await expect(pins).toHaveCount(2)
  await page.locator('[data-settings-shortcut="terminal"]').click()
  await expect
    .poll(() => page.evaluate(() => window.__store!.getState().activeView))
    .toBe('settings')
})
