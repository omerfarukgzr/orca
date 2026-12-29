// Fork: a clicked outside link goes to the system browser; a local server's link stays in Orca.
import { expect } from '@stablyai/playwright-test'
import { test } from '../desktop/electron-fixtures/orca-app'
import { focusActiveTerminalInput } from '../terminal/input/terminal'
import { getTerminalContent } from '../terminal/layout/terminal-pane-identity'
import { waitForActiveTerminalManager } from '../terminal/layout/terminal-pane-operations'
import { waitForActiveWorktree, waitForSessionReady } from '../desktop/renderer-probes/store'

test('terminal links open where their sign-in is', async ({ orcaPage: page, electronApp }) => {
  await electronApp.evaluate(({ shell }) => {
    const opened: string[] = []
    Reflect.set(globalThis, 'openedOutside', opened)
    shell.openExternal = async (url) => {
      opened.push(url)
    }
  })
  await waitForSessionReady(page)
  await waitForActiveWorktree(page)
  await waitForActiveTerminalManager(page)
  await page.evaluate(() =>
    window.__store!.getState().updateSettings({
      openLinksInApp: true,
      openLinksInAppPreferencePrompted: true,
      openLinksInAppInBackground: true
    })
  )
  const outside = (): Promise<string[]> =>
    electronApp.evaluate((): string[] => Reflect.get(globalThis, 'openedOutside'))
  const inOrca = (): Promise<string> =>
    page.evaluate(() => JSON.stringify(window.__store!.getState().browserTabsByWorktree))
  const clickLink = async (url: string): Promise<void> => {
    // The shell may still be starting and drop the first keys, so retype until the link is on the top row.
    await expect(async () => {
      await focusActiveTerminalInput(page)
      await page.keyboard.type(`clear; echo ${url}`)
      await page.keyboard.press('Enter')
      await page.waitForTimeout(1500)
      expect((await getTerminalContent(page)).trimStart().startsWith(url)).toBe(true)
    }).toPass({ timeout: 30_000 })
    const screen = page.locator('.xterm-screen:visible').first()
    await screen.hover({ position: { x: 60, y: 8 } })
    await page.waitForTimeout(300)
    await screen.click({ position: { x: 62, y: 8 }, modifiers: ['ControlOrMeta'] })
  }

  await clickLink('https://github.com/stablyai/orca')
  await expect.poll(outside).toEqual(['https://github.com/stablyai/orca'])
  expect(await inOrca()).not.toContain('github.com')

  await clickLink('http://localhost:9/yerel')
  await expect.poll(inOrca).toContain('localhost:9/yerel')
  expect(await outside()).toHaveLength(1)
})
