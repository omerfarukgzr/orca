// Fork: an address the project already has open is not opened again by the real `orca` CLI, also when the
// site moves it on to another one; a page nobody looked at closes with its agent, a seen one stays.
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

test('an agent’s pages do not pile up', async ({ browserName: _browser }, testInfo) => {
  test.setTimeout(240_000)
  const server = createServer((request, response) => {
    response.writeHead(200, { 'Content-Type': 'text/html' })
    // Like Vue Router's `router.replace` once the page has asked its server where to go.
    const moves = request.url?.startsWith('/cevap/')
      ? `<script>setTimeout(() => history.replaceState(null, '', '/istek/1'), 1500)</script>`
      : ''
    response.end(`<title>${request.url}</title><h1>${request.url}</h1>${moves}`)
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
    const pagesAt = (pathname: string) =>
      page.evaluate(
        (end) =>
          Object.values(window.__store!.getState().browserPagesByWorkspace)
            .flat()
            .filter(({ url }) => url.endsWith(end))
            .map(({ id }) => id),
        pathname
      )

    const p1 = await open(first, '/kontrol')
    await test.step('the same address is the same page, for any agent', async () => {
      await expect(rows(page, first)).toHaveCount(1)
      expect(await open(second, '/kontrol')).toBe(p1)
      expect(await pagesAt('/kontrol')).toEqual([p1])
      expect(await front(page)).toBe('terminal')
    })

    await test.step('an outside site is left to Chrome, a local one still loads', async () => {
      const outside = 'github.com/stablyai/orca'
      for (const command of [
        ['tab', 'create', '--url', `https://${outside}`],
        ['tab', 'create', '--url', outside],
        ['goto', '--page', p1, '--url', `https://${outside}`]
      ]) {
        await expect(orca(first, ...command)).rejects.toThrow('/usr/bin/open -g')
      }
      expect(await pagesAt(outside)).toEqual([])
      await orca(first, 'goto', '--page', p1, '--url', `${origin}/kontrol`)
      expect(await pagesAt('/kontrol')).toEqual([p1])
    })

    await test.step('a page nobody looked at closes with its agent', async () => {
      await orca(first, 'tab', 'close', '--page', p1)
      await expect(rows(page, first)).toHaveCount(0)
    })

    await test.step('pages opened at once all close with their agent', async () => {
      const ids = await Promise.all(
        Array.from({ length: 8 }, (_, index) => open(first, `/toplu/${index}`))
      )
      await expect(rows(page, first)).toHaveCount(8)
      const answers = await Promise.all(ids.map((id) => orca(first, 'tab', 'close', '--page', id)))
      expect(answers.map((answer) => answer.trim())).toEqual(ids.map(() => 'Tab closed'))
      await expect(rows(page, first)).toHaveCount(0)
    })

    await test.step('pages an agent left close with its terminal, once no other agent has them', async () => {
      const closeTerminal = (tabId: string) =>
        page.evaluate((id) => window.__store!.getState().closeTab(id, { reason: 'user' }), tabId)
      const third = await page.evaluate((id) => {
        const s = window.__store!.getState()
        const tab = s.createTab(id)
        s.setAgentStatus(`${tab.id}:${crypto.randomUUID()}`, {
          state: 'working',
          prompt: 'x',
          agentType: 'claude'
        } as never)
        s.setActiveTab(tab.id)
        s.setActiveTabType('terminal', id)
        return tab.id
      }, worktreeId)
      await page.waitForTimeout(1500)
      await open(third, '/unutulan')
      const shared = await open(third, '/ortak')
      expect(await open(second, '/ortak')).toBe(shared)
      await expect(rows(page, third)).toHaveCount(2)
      await closeTerminal(third)
      await expect.poll(() => pagesAt('/unutulan'), { timeout: 15_000 }).toEqual([])
      expect(await pagesAt('/ortak')).toEqual([shared])
      expect(await front(page)).toBe('terminal')
      await orca(second, 'tab', 'close', '--page', shared)
    })

    await test.step('an address the site moves on finds its page, whoever opened it', async () => {
      await page.evaluate(
        ({ id, url }) =>
          void window.__store!.getState().createBrowserTab(id, url, { activate: true }),
        { id: worktreeId, url: `${origin}/cevap/1` }
      )
      await expect.poll(() => pagesAt('/istek/1'), { timeout: 20_000 }).toHaveLength(1)
      const [mine] = await pagesAt('/istek/1')
      expect(await open(first, '/cevap/1')).toBe(mine)
      expect(await open(second, '/cevap/1')).toBe(mine)
      expect(await orca(first, 'tab', 'close', '--page', mine)).toContain('Tab left open')
      expect(await pagesAt('/istek/1')).toEqual([mine])
    })

    await test.step('and still does after a restart', async () => {
      const [mine] = await pagesAt('/istek/1')
      await page.waitForTimeout(1500)
      await session.close(launched.app)
      launched = await session.launch()
      page = launched.page
      await expect.poll(() => pagesAt('/istek/1'), { timeout: 30_000 }).toEqual([mine])
      expect(await open(first, '/cevap/1')).toBe(mine)
      expect(await pagesAt('/istek/1')).toEqual([mine])
    })
  } finally {
    await session.dispose(launched.app)
    server.closeAllConnections()
    server.close()
  }
})
