// Fork: going to one session of another project leaves the session last front there unread. Orca alone reads
// it on the way, which the first half shows with the switch off.
import { expect, type Page } from '@stablyai/playwright-test'
import { test } from '../desktop/electron-fixtures/orca-app'
import {
  ensureTerminalVisible,
  getAllWorktreeIds,
  waitForActiveWorktree,
  waitForSessionReady
} from '../desktop/renderer-probes/store'

type Session = { tabId: string; paneKey: string }

async function newSession(page: Page, worktreeId: string, name: string): Promise<Session> {
  const tabId = await page.evaluate(
    ({ worktreeId, name }) => {
      const s = window.__store!.getState()
      const tab = s.createTab(worktreeId)
      s.setTabCustomTitle(tab.id, name)
      s.setActiveTab(tab.id)
      s.setActiveTabType('terminal', worktreeId)
      return tab.id
    },
    { worktreeId, name }
  )
  const leaf = () =>
    page.evaluate(
      (id) => window.__store!.getState().terminalLayoutsByTabId[id]?.activeLeafId ?? null,
      tabId
    )
  await expect.poll(leaf, { timeout: 15_000 }).not.toBeNull()
  return { tabId, paneKey: `${tabId}:${await leaf()}` }
}

const goTo = (page: Page, worktreeId: string): Promise<void> =>
  page.evaluate((id) => window.__store!.getState().setActiveWorktree(id) as never, worktreeId)

const setState = (page: Page, { paneKey }: Session, state: 'working' | 'done'): Promise<void> =>
  page.evaluate(
    ({ paneKey, state }) =>
      window
        .__store!.getState()
        .setAgentStatus(paneKey, { state, prompt: 'x', agentType: 'claude' } as never),
    { paneKey, state }
  )

const isRead = (page: Page, { paneKey }: Session): Promise<boolean> =>
  page.evaluate(
    // A session on screen while it worked was looked at then; read means looked at since it finished.
    (key) => {
      const { acknowledgedAgentsByPaneKey, agentStatusByPaneKey } = window.__store!.getState()
      const status = agentStatusByPaneKey.get(key)
      return (
        status !== undefined && (acknowledgedAgentsByPaneKey[key] ?? 0) >= status.stateStartedAt
      )
    },
    paneKey
  )

const lastLooked = (page: Page, worktreeId: string, { tabId }: Session): Promise<number> =>
  page.evaluate(
    ({ worktreeId, tabId }) =>
      window
        .__store!.getState()
        .unifiedTabsByWorktree[worktreeId]?.find((tab) => tab.entityId === tabId)?.lastFocusedAt ??
      0,
    { worktreeId, tabId }
  )

const frontTab = (page: Page): Promise<string | null> =>
  page.evaluate(() => window.__store!.getState().activeTabId)

test('only the session that was opened is read', async ({ orcaPage: page }) => {
  test.setTimeout(180_000)
  await waitForSessionReady(page)
  const here = await waitForActiveWorktree(page)
  await ensureTerminalVisible(page)
  // The hidden test window never has focus, and Orca reads nothing without it.
  await page.evaluate(() => {
    document.hasFocus = () => true
    Object.defineProperty(document, 'visibilityState', { get: () => 'visible' })
  })
  await page.evaluate(() =>
    window.__store!.getState().updateSettings({ customProjectView: true } as never)
  )
  const there = (await getAllWorktreeIds(page)).find((id) => id !== here)!

  const visit = async (
    on: boolean
  ): Promise<{ passed: Session; asked: Session; looked: number }> => {
    await page.evaluate(
      (value) =>
        window.__store!.getState().updateSettings({
          customFeatures: { enabled: { 'read-only-opened': value } }
        } as never),
      on
    )
    await goTo(page, there)
    const asked = await newSession(page, there, `istenen ${on}`)
    const passed = await newSession(page, there, `son açık ${on}`)
    await setState(page, asked, 'working')
    await setState(page, passed, 'working')
    await page.waitForTimeout(500)
    await goTo(page, here)
    await page.waitForTimeout(500)
    await setState(page, asked, 'done')
    await setState(page, passed, 'done')
    await page.waitForTimeout(500)
    const looked = await lastLooked(page, there, passed)
    expect(await isRead(page, passed)).toBe(false)
    await page
      .getByRole('treeitem')
      .filter({ hasText: `istenen ${on}` })
      .first()
      .click()
    await expect.poll(() => frontTab(page)).toBe(asked.tabId)
    await expect.poll(() => isRead(page, asked)).toBe(true)
    // Past the longest an opening may take.
    await page.waitForTimeout(2000)
    return { passed, asked, looked }
  }

  await test.step('Orca alone reads the session it passes', async () => {
    const { passed } = await visit(false)
    expect(await isRead(page, passed)).toBe(true)
  })

  await test.step('with the switch on it stays unread until it is opened', async () => {
    const { passed, looked } = await visit(true)
    expect(await isRead(page, passed)).toBe(false)
    expect(await lastLooked(page, there, passed)).toBe(looked)
    await page.getByRole('treeitem').filter({ hasText: 'son açık true' }).first().click()
    await expect.poll(() => isRead(page, passed)).toBe(true)
  })
})
