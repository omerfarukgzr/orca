// Fork: − and + on the status bar resize the terminal text, and typing stays in the terminal.
import { expect } from '@stablyai/playwright-test'
import { test } from '../desktop/electron-fixtures/orca-app'
import { focusActiveTerminalInput } from '../terminal/input/terminal'
import { waitForActiveTerminalManager } from '../terminal/layout/terminal-pane-operations'
import { waitForActiveWorktree, waitForSessionReady } from '../desktop/renderer-probes/store'

test('the status bar stepper changes the terminal font size', async ({ orcaPage: page }) => {
  await waitForSessionReady(page)
  await waitForActiveWorktree(page)
  await waitForActiveTerminalManager(page)
  await focusActiveTerminalInput(page)
  const input = page.locator('.xterm-helper-textarea:focus')
  await expect(input).toHaveCount(1)
  const size = (): Promise<number | undefined> =>
    page.evaluate(() => window.__store!.getState().settings?.terminalFontSize)
  const start = (await size()) ?? 14
  const stepper = page.locator('[data-custom-terminal-zoom]')
  await expect(stepper).toContainText(String(start))
  const buttons = stepper.locator('button')
  // Two quick presses must both count.
  await buttons.nth(1).dblclick()
  await expect(stepper).toContainText(String(start + 2))
  expect(await size()).toBe(start + 2)
  await buttons.nth(0).click()
  await expect(stepper).toContainText(String(start + 1))
  await expect(input).toHaveCount(1)
  await page
    .locator('[data-orca-status-bar]')
    .screenshot({ path: test.info().outputPath('status-bar.png') })
})
