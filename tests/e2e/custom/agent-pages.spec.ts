// Fork: pages an agent opens with the real `orca` CLI carry its icon in the sidebar, stay when the agent
// closes them, are reused by its next check, and survive a restart.
import { execFile } from 'node:child_process'
import { createServer } from 'node:http'
import path from 'node:path'
import { promisify } from 'node:util'
import { expect, test, type Page } from '@stablyai/playwright-test'
import {
  attachRepoAndOpenTerminal,
  createRestartSession
} from '../desktop/electron-fixtures/orca-restart'
import { createSeededTestRepo } from '../workspaces/repository-fixtures/seeded-test-repo'

const run = promisify(execFile)

test('an agent’s pages carry its icon and stay open', async ({
  browserName: _browser
}, testInfo) => {
  test.setTimeout(240_000)
  const server = createServer((request, response) => {
    response.writeHead(200, { 'Content-Type': 'text/html' })
    response.end(`<title>${request.url}</title><h1>${request.url}</h1><button>Kaydet</button>`)
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  const origin = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`
  const repo = createSeededTestRepo()
  const session = createRestartSession(testInfo)
  const orca = async (tabId: string, ...args: string[]): Promise<string> => {
    const { ORCA_TERMINAL_HANDLE: _handle, ELECTRON_RUN_AS_NODE: _node, ...env } = process.env
    const { stdout } = await run(
      process.execPath,
      [path.join(process.cwd(), 'out/cli/index.js'), ...args],
      { cwd: repo, env: { ...env, ORCA_USER_DATA_PATH: session.userDataDir, ORCA_TAB_ID: tabId } }
    )
    return stdout
  }
  const open = async (tabId: string, url: string, ...more: string[]): Promise<string> =>
    (await orca(tabId, 'tab', 'create', '--url', `${origin}${url}`, ...more))
      .trim()
      .split(' ')
      .at(-1)!
  const rows = (page: Page, tabId: string) =>
    page.getByRole('treeitem').filter({ has: page.locator(`[data-agent-page="${tabId}"]`) })
  const front = (page: Page) =>
    page.evaluate(() => window.__store!.getState().activeTabType as string)

  let launched = await session.launch()
  try {
    let { page } = launched
    const worktreeId = await attachRepoAndOpenTerminal(page, repo)
    await page.evaluate(() =>
      window.__store!.getState().updateSettings({ customProjectView: true } as never)
    )
    const agents = await page.evaluate((id) => {
      const s = window.__store!.getState()
      return ['ilk oturum', 'ikinci oturum'].map((name) => {
        const tab = s.createTab(id)
        s.setTabCustomTitle(tab.id, name)
        s.setActiveTab(tab.id)
        s.setActiveTabType('terminal', id)
        return tab.id
      })
    }, worktreeId)
    const [first, second] = agents
    await page.waitForTimeout(1500)
    await page.evaluate((ids) => {
      const s = window.__store!.getState()
      for (const id of ids) {
        const leaf = s.terminalLayoutsByTabId[id]?.activeLeafId ?? crypto.randomUUID()
        s.setAgentStatus(`${id}:${leaf}`, {
          state: 'working',
          prompt: 'x',
          agentType: 'claude'
        } as never)
      }
    }, agents)
    await page.evaluate(
      ({ id, url }) =>
        void window.__store!.getState().createBrowserTab(id, url, { activate: false }),
      { id: worktreeId, url: `${origin}/benim` }
    )

    const p1 = await open(first, '/kontrol-1')
    await test.step('1+5: its icon on its page only, and the screen stays where it was', async () => {
      await expect(rows(page, first)).toHaveCount(1)
      await expect(rows(page, first)).toContainText('/kontrol-1')
      expect(await front(page)).toBe('terminal')
      await open(second, '/ikinci')
      await expect(rows(page, second)).toHaveCount(1)
      await expect(rows(page, first)).toHaveCount(1)
    })

    await test.step('2: the agent’s close leaves the page', async () => {
      expect(await orca(first, 'tab', 'close', '--page', p1)).toContain('Tab closed')
      await page.waitForTimeout(1000)
      await expect(rows(page, first)).toHaveCount(1)
    })

    await test.step('3: the next check goes on in it, with the earlier address behind it', async () => {
      expect(await open(first, '/kontrol-2')).toBe(p1)
      await expect(rows(page, first)).toHaveCount(1)
      await expect(rows(page, first)).toContainText('/kontrol-2')
      const at = async (expression: string) =>
        await orca(first, 'eval', '--page', p1, '--expression', expression)
      expect(await at('location.pathname')).toContain('/kontrol-2')
      await orca(first, 'back', '--page', p1)
      await expect.poll(() => at('location.pathname')).toContain('/kontrol-1')
    })

    await test.step('4: a page it did not close is left alone', async () => {
      expect(await open(first, '/sana')).not.toBe(p1)
      await expect(rows(page, first)).toHaveCount(2)
    })

    await test.step('5: watching it: the agent’s cursor shows over its click', async () => {
      await rows(page, first).first().click()
      await expect.poll(() => front(page)).toBe('browser')
      const snapshot = await orca(first, 'snapshot', '--page', p1)
      const ref =
        /button "Kaydet" \[ref=(\w+)\]/.exec(snapshot)?.[1] ?? /ref=(\w+)/.exec(snapshot)![1]
      await orca(first, 'click', '--page', p1, '--element', `@${ref}`)
      await expect(page.getByTestId('browser-agent-cursor').first()).toBeAttached()
      await page.screenshot({ path: testInfo.outputPath('sayfalar.png') })
    })

    await test.step('6: the icons come back after a restart', async () => {
      await page.waitForTimeout(1500)
      await session.close(launched.app)
      launched = await session.launch()
      page = launched.page
      await expect(rows(page, first)).toHaveCount(2, { timeout: 30_000 })
      await expect(rows(page, second)).toHaveCount(1)
    })

    await test.step('2+6: pages outlive their terminal, and × closes just the one', async () => {
      await page.evaluate((id) => window.__store!.getState().closeTab(id), first)
      await page.waitForTimeout(1000)
      await expect(rows(page, first)).toHaveCount(2)
      const row = rows(page, first).first()
      await row.hover()
      await row.locator('..').getByRole('button', { name: 'Sayfayı kapat' }).click()
      await expect(rows(page, first)).toHaveCount(1)
      await expect(rows(page, second)).toHaveCount(1)
    })
  } finally {
    await session.dispose(launched.app)
    server.closeAllConnections()
    server.close()
  }
})
