// Fork: an opener's handoffs fold away in the sidebar and drop down as a list from its tab. The one he is in and
// the one waiting for his answer stay out of the fold.
import { expect, type Page } from '@stablyai/playwright-test'
import { test } from '../desktop/electron-fixtures/orca-app'
import {
  ensureTerminalVisible,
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

const setState = (page: Page, { paneKey }: Session, state: 'waiting' | 'done'): Promise<void> =>
  page.evaluate(
    ({ paneKey, state }) => {
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the store fills in the rest of a hook's status.
      const status = { state, prompt: 'x', agentType: 'claude' } as never
      window.__store!.getState().setAgentStatus(paneKey, status)
    },
    { paneKey, state }
  )

const frontTab = (page: Page): Promise<string | null> =>
  page.evaluate(() => window.__store!.getState().activeTabId)

test('handoffs fold in the sidebar and list down from the tab', async ({ orcaPage: page }) => {
  test.setTimeout(180_000)
  await waitForSessionReady(page)
  const worktreeId = await waitForActiveWorktree(page)
  await ensureTerminalVisible(page)
  await page.evaluate(() => {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the fork's switch is a real setting that Orca's own type does not list.
    const view = { customProjectView: true } as never
    return window.__store!.getState().updateSettings(view)
  })
  const opener = await newSession(page, worktreeId, 'Opener')
  const kids = [
    await newSession(page, worktreeId, 'Kid one'),
    await newSession(page, worktreeId, 'Kid two'),
    await newSession(page, worktreeId, 'Kid three')
  ]
  for (const kid of kids) {
    await setState(page, kid, 'done')
  }
  await page.evaluate(
    ({ parent, children }) =>
      window.orcaHandoffLinks!.write(Object.fromEntries(children.map((id) => [id, parent]))),
    { parent: opener.tabId, children: kids.map((kid) => kid.tabId) }
  )
  await page.evaluate((id) => window.__store!.getState().setActiveTab(id), opener.tabId)
  const card = page.locator('[data-pv-card]')
  const branch = card.locator('[data-pv-handoff]')
  const fold = card.locator('[data-handoff-fold]')
  await expect(branch).toHaveCount(3, { timeout: 10_000 })
  const shot = (name: string) => page.screenshot({ path: test.info().outputPath(`${name}.png`) })
  await shot('open')

  // × once slid under the pointer on its way to the fold and closed the tab.
  await page.mouse.move(900, 600)
  const resting = await fold.boundingBox()
  await fold.hover()
  expect(await fold.boundingBox()).toEqual(resting)
  await shot('hover')
  await fold.click()
  await expect(branch).toHaveCount(0)
  await expect(fold).toHaveText('3')
  expect(await fold.boundingBox()).toEqual(resting)
  expect(await frontTab(page)).toBe(opener.tabId)
  await shot('folded')

  await setState(page, kids[1], 'waiting')
  await expect(branch).toHaveCount(1)
  await expect(branch).toContainText('Kid two')
  await shot('folded-waiting')
  await setState(page, kids[1], 'done')
  await expect(branch).toHaveCount(0)

  const slot = page.locator(`[data-tab-strip-slot="${opener.tabId}"]`)
  const width = async () => (await slot.boundingBox())!.width
  const before = await width()
  await slot.locator('[data-handoff-toggle]').click()
  const items = page.locator('[data-handoff-list] [data-handoff-item]')
  await expect(items).toHaveText(['Kid one', 'Kid two', 'Kid three'])
  expect(await width()).toBe(before)
  await shot('tab-list')
  await items.nth(2).click()
  await expect.poll(() => frontTab(page)).toBe(kids[2].tabId)
  await expect(branch).toHaveCount(1)
  await expect(branch).toContainText('Kid three')
  await shot('in-handoff')

  // The fold outlives a restart: a reload reads it back.
  expect(await page.evaluate(() => localStorage.getItem('orca.custom.handoffFolds'))).toContain(
    opener.tabId
  )
  await fold.click()
  await expect(branch).toHaveCount(3)
})
