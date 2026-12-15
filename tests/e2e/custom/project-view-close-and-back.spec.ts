// Fork: closing a tab stays in its project and layer; the mouse's back button (a native swipe from
// Logi Options+) steps a page's own history, or the terminals seen before.
import { createServer } from 'node:http'
import { expect, type ElectronApplication, type Page } from '@stablyai/playwright-test'
import { test } from '../desktop/electron-fixtures/orca-app'
import {
  ensureTerminalVisible,
  getAllWorktreeIds,
  waitForActiveWorktree,
  waitForSessionReady
} from '../desktop/renderer-probes/store'

type Front = { worktreeId: string | null; type: string; tabId: string | null }

const front = (page: Page): Promise<Front> =>
  page.evaluate(() => {
    const s = window.__store!.getState()
    const id = s.activeWorktreeId
    const group = id
      ? s.groupsByWorktree[id]?.find((g) => g.id === s.activeGroupIdByWorktree[id])
      : undefined
    return { worktreeId: id, type: s.activeTabType, tabId: group?.activeTabId ?? null }
  })

const expectFront = async (page: Page, want: Front): Promise<void> => {
  await expect.poll(() => front(page), { timeout: 8000 }).toEqual(want)
  // Orca's late pick arrived about 30 ms after the close; the answer must hold.
  await page.waitForTimeout(700)
  expect(await front(page)).toEqual(want)
}

const strip = (page: Page, entityId: string) =>
  page.locator(`[data-tab-strip-slot="${entityId}"]`).first()

async function newTab(
  page: Page,
  worktreeId: string,
  url?: string
): Promise<{ id: string; entity: string }> {
  const entity = await page.evaluate(
    ({ worktreeId, url }) => {
      const s = window.__store!.getState()
      if (url) {
        return s.createBrowserTab(worktreeId, url, { activate: true }).id
      }
      const tab = s.createTab(worktreeId)
      s.setActiveTab(tab.id)
      s.setActiveTabType('terminal', worktreeId)
      return tab.id
    },
    { worktreeId, url }
  )
  const read = () =>
    page.evaluate(
      ({ worktreeId, entity }) =>
        window
          .__store!.getState()
          .unifiedTabsByWorktree[worktreeId]?.find((t) => t.entityId === entity)?.id ?? null,
      { worktreeId, entity }
    )
  await expect.poll(read).not.toBeNull()
  await page.waitForTimeout(500)
  return { id: (await read())!, entity }
}

const mouse = (app: ElectronApplication, button: 'back' | 'forward'): Promise<void> =>
  app.evaluate(
    ({ BrowserWindow }, swipe) => {
      BrowserWindow.getAllWindows()[0].emit('swipe', {}, swipe)
    },
    button === 'back' ? 'left' : 'right'
  )

test('closing and going back stay in the project and the layer', async ({
  orcaPage: page,
  electronApp
}) => {
  test.setTimeout(180_000)
  const server = createServer((request, response) => {
    response.writeHead(200, { 'Content-Type': 'text/html' })
    response.end(`<title>${request.url}</title><h1>${request.url}</h1>`)
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  const origin = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`
  try {
    await waitForSessionReady(page)
    const main = await waitForActiveWorktree(page)
    await ensureTerminalVisible(page)
    await page.evaluate(() =>
      window.__store!.getState().updateSettings({ customProjectView: true } as never)
    )
    const side = (await getAllWorktreeIds(page)).find((id) => id !== main)!
    const terminal = (worktreeId: string, tabId: string): Front => ({
      worktreeId,
      type: 'terminal',
      tabId
    })
    const browser = (tabId: string): Front => ({ worktreeId: main, type: 'browser', tabId })

    const t1 = await newTab(page, main)
    const t2 = await newTab(page, main)
    // Real clicks: they record focus, which ⌥Tab's choice of terminal reads.
    await strip(page, t1.entity).click()
    await page.waitForTimeout(400)
    await strip(page, t2.entity).click()
    await page.waitForTimeout(400)
    const p1 = await newTab(page, main, `${origin}/p1`)
    const p2 = await newTab(page, main, `${origin}/p2`)

    await test.step('2: closing a page shows the other page, though a terminal was seen last', async () => {
      await strip(page, p1.entity).click()
      await page.waitForTimeout(400)
      await page.evaluate(() => window.dispatchEvent(new Event('orca-custom:project-view-swap')))
      await expectFront(page, terminal(main, t2.id))
      await page.evaluate(() => window.dispatchEvent(new Event('orca-custom:project-view-swap')))
      await expectFront(page, browser(p1.id))
      await strip(page, p1.entity).click({ button: 'middle' })
      await expectFront(page, browser(p2.id))
    })

    await test.step('3: back over a page steps the page, and never leaves it', async () => {
      const url = () =>
        page.evaluate(() => {
          const view = [...document.querySelectorAll('webview')].find(
            (v) => v.getBoundingClientRect().width > 0
          ) as Electron.WebviewTag | undefined
          return view?.getURL() ?? ''
        })
      await expect.poll(url).toBe(`${origin}/p2`)
      await page.evaluate(
        (next) =>
          (
            [...document.querySelectorAll('webview')].find(
              (v) => v.getBoundingClientRect().width > 0
            ) as Electron.WebviewTag
          ).loadURL(next),
        `${origin}/p2-next`
      )
      await expect.poll(url).toBe(`${origin}/p2-next`)
      await mouse(electronApp, 'back')
      await expect.poll(url).toBe(`${origin}/p2`)
      await mouse(electronApp, 'forward')
      await expect.poll(url).toBe(`${origin}/p2-next`)
      for (let i = 0; i < 4; i += 1) {
        await mouse(electronApp, 'back')
        await page.waitForTimeout(250)
      }
      await expectFront(page, browser(p2.id))
    })

    await test.step('2: the last page closes onto the last terminal', async () => {
      await strip(page, p2.entity).click({ button: 'middle' })
      await expectFront(page, terminal(main, t2.id))
    })

    await test.step('4: back over terminals walks the tabs seen before, across worktrees', async () => {
      await strip(page, t1.entity).click()
      await expectFront(page, terminal(main, t1.id))
      await page.evaluate((id) => window.__store!.getState().setActiveWorktree(id), side)
      // Orca opens an empty worktree's first terminal itself; arriving late it would cover s1.
      await expect
        .poll(() =>
          page.evaluate(
            (id) => window.__store!.getState().unifiedTabsByWorktree[id]?.length ?? 0,
            side
          )
        )
        .toBeGreaterThan(0)
      await page.waitForTimeout(500)
      const s1 = await newTab(page, side)
      await expectFront(page, terminal(side, s1.id))
      await mouse(electronApp, 'back')
      // Opening the side worktree may have shown its own first tab on the way.
      if ((await front(page)).worktreeId === side) {
        await page.waitForTimeout(500)
      }
      for (let i = 0; i < 3 && (await front(page)).worktreeId === side; i += 1) {
        await mouse(electronApp, 'back')
        await page.waitForTimeout(700)
      }
      await expectFront(page, terminal(main, t1.id))
      await mouse(electronApp, 'back')
      await expectFront(page, terminal(main, t2.id))
      await mouse(electronApp, 'forward')
      await expectFront(page, terminal(main, t1.id))
    })

    await test.step('1: closing a worktree’s last terminal shows the project’s last one', async () => {
      await page.evaluate((id) => window.__store!.getState().setActiveWorktree(id), side)
      await page.waitForTimeout(600)
      for (let i = 0; i < 4; i += 1) {
        const now = await front(page)
        if (now.worktreeId !== side) {
          break
        }
        const entity = await page.evaluate(
          ({ side, id }) =>
            window.__store!.getState().unifiedTabsByWorktree[side].find((t) => t.id === id)!
              .entityId,
          { side, id: now.tabId }
        )
        await strip(page, entity).click({ button: 'middle' })
        await page.waitForTimeout(900)
      }
      await expectFront(page, terminal(main, t1.id))
      await page.screenshot({ path: test.info().outputPath('son-terminal-kapaninca.png') })
    })
  } finally {
    server.closeAllConnections()
    server.close()
  }
})
