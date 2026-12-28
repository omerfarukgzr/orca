// Fork: the open tab's icon folds the right panel and leaves the icons; pressing it again opens the panel.
import { expect } from '@stablyai/playwright-test'
import { test } from '../desktop/electron-fixtures/orca-app'
import { waitForActiveTerminalManager } from '../terminal/layout/terminal-pane-operations'
import { waitForActiveWorktree, waitForSessionReady } from '../desktop/renderer-probes/store'

test('the open tab icon folds and reopens the right panel', async ({ orcaPage: page }, info) => {
  await waitForSessionReady(page)
  await waitForActiveWorktree(page)
  await waitForActiveTerminalManager(page)
  await page.evaluate(() => {
    const state = window.__store!.getState()
    state.setActivityBarPosition('side')
    state.showRightSidebarFiles()
  })
  const sidebar = page.locator('[data-right-sidebar-open]')
  const files = sidebar.locator('[data-activity-item-id="explorer"]')
  const width = async (): Promise<number> => (await sidebar.boundingBox())?.width ?? 0
  await expect(files).toHaveAttribute('aria-current', 'page')
  await expect.poll(width).toBeGreaterThan(200)
  const openWidth = await width()
  const openIcon = await files.boundingBox()

  await files.click()
  await expect.poll(width).toBe(41)
  expect(await files.boundingBox()).toEqual(openIcon)
  await expect(files).not.toHaveAttribute('aria-current', 'page')
  await page.screenshot({ path: info.outputPath('folded.png') })

  // The icons are still there after a reload.
  await page.reload()
  await waitForSessionReady(page)
  await expect.poll(width).toBe(41)

  await files.click()
  await expect.poll(width).toBe(openWidth)
  await page.screenshot({ path: info.outputPath('open.png') })

  // Another tab's icon opens the folded panel on that tab.
  const other = sidebar.locator('[data-activity-item-id]:not([data-activity-item-id="explorer"])')
  await files.click()
  await expect.poll(width).toBe(41)
  await other.first().click()
  await expect.poll(width).toBe(openWidth)
  await expect(other.first()).toHaveAttribute('aria-current', 'page')

  // The window's own toggle hides the icons too.
  await sidebar.locator('button.sidebar-toggle').click()
  await expect(sidebar).toHaveCount(0)
})
