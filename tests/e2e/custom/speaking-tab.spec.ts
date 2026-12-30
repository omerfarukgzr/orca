// Fork: while a reply is read aloud, a speaker stands beside its session, or on what hides that session.
import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, type ElectronApplication, type Page } from '@stablyai/playwright-test'
import { test } from '../desktop/electron-fixtures/orca-app'
import {
  ensureTerminalVisible,
  waitForActiveWorktree,
  waitForSessionReady
} from '../desktop/renderer-probes/store'
import {
  createRuntimeDesktopPairingOffer,
  launchPairedElectronClient
} from '../remote/paired-runtime/client-hosts/paired-electron-client'

const settings = {
  customProjectView: true,
  customFeatures: { enabled: { 'desktop-relay-pairing': false } }
}

/** What ses-sira.py does around one reply, in the app's own home. */
async function voiceOf(app: ElectronApplication) {
  const home = await app.evaluate(({ app }) => app.getPath('home'))
  const dir = join(home, '.claude/voice')
  mkdirSync(dir, { recursive: true })
  const file = join(dir, 'okunan.json')
  return {
    reads: (oturum: string, sekme = '', seconds = 90): void => {
      writeFileSync(
        `${file}.tmp`,
        JSON.stringify({ oturum, sekme, bitis: Date.now() / 1000 + seconds })
      )
      renameSync(`${file}.tmp`, file)
    },
    ends: (): void => rmSync(file, { force: true })
  }
}

async function openSessions(page: Page, names: string[]): Promise<Record<string, string>> {
  await waitForSessionReady(page)
  const worktreeId = await waitForActiveWorktree(page)
  await ensureTerminalVisible(page)
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the fork's switches are real settings that Orca's own type does not list.
  await page.evaluate((next) => window.__store!.getState().updateSettings(next as never), settings)
  const ids: Record<string, string> = {}
  for (const name of names) {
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
    const leaf = (): Promise<string | null> =>
      page.evaluate(
        (id) => window.__store!.getState().terminalLayoutsByTabId[id]?.activeLeafId ?? null,
        tabId
      )
    await expect.poll(leaf, { timeout: 15_000 }).not.toBeNull()
    ids[name] = tabId
    await page.evaluate(
      ({ paneKey, name }) => {
        // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the store fills in the rest of a hook's status.
        const status = { state: 'done', prompt: 'x', agentType: 'claude' } as never
        const session = { key: 'session_id' as const, id: `session-${name}` }
        window
          .__store!.getState()
          .setAgentStatus(paneKey, status, undefined, undefined, undefined, {
            providerSession: session
          })
      },
      { paneKey: `${tabId}:${await leaf()}`, name }
    )
  }
  return ids
}

/** What each lit speaker stands beside, by its title: sidebar first, then the strip. */
const lit = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const places = {
      'side-group': '[data-pv-bundle-name]',
      side: '[data-pv-row]',
      'strip-group': '[data-bundle-label]',
      list: '[data-handoff-item]',
      strip: '[data-tab-strip-slot]'
    }
    return [...document.querySelectorAll('[data-speaking]')].map((mark) => {
      const place = Object.entries(places).find(([, selector]) => mark.closest(selector))
      const title = place && mark.closest(place[1])?.querySelector('.truncate > span, .truncate')
      return place ? `${place[0]} ${title?.textContent?.trim()}` : 'header'
    })
  })

const hasMuteKey = (app: ElectronApplication): Promise<boolean> =>
  app.evaluate(({ globalShortcut }) => globalShortcut.isRegistered('Alt+Escape'))

test('the session being read aloud carries a speaker', async ({
  orcaPage: page,
  electronApp
}, testInfo) => {
  // Three real terminals start one after another.
  test.setTimeout(180_000)
  const ids = await openSessions(page, ['Solo', 'Opener', 'Kid'])
  const voice = await voiceOf(electronApp)
  const shot = (name: string) => page.screenshot({ path: testInfo.outputPath(`${name}.png`) })
  const card = page.locator('[data-pv-card]')
  await expect(card.locator('.compact-agent-row')).toHaveCount(3)
  expect(await lit(page)).toEqual([])
  expect(await hasMuteKey(electronApp)).toBe(false)

  voice.reads('session-Solo')
  await expect.poll(() => lit(page)).toEqual(['side Solo', 'strip Solo'])
  expect(await hasMuteKey(electronApp)).toBe(true)
  await shot('own-row')
  // A background conversation carries another tab's id; its own conversation decides.
  voice.reads('session-Opener', ids.Solo)
  await expect.poll(() => lit(page)).toEqual(['side Opener', 'strip Opener'])
  // No pane is known to show it: its tab id is all there is.
  voice.reads('session-unknown', ids.Solo)
  await expect.poll(() => lit(page)).toEqual(['side Solo', 'strip Solo'])
  voice.ends()
  await expect.poll(() => lit(page)).toEqual([])
  await expect.poll(() => hasMuteKey(electronApp), { timeout: 6_000 }).toBe(false)

  await page.evaluate(([kid, opener]) => window.orcaHandoffLinks!.write({ [kid]: opener }), [
    ids.Kid,
    ids.Opener
  ] as const)
  await expect(card.locator('[data-pv-handoff]')).toHaveCount(1, { timeout: 10_000 })
  await page.evaluate((id) => window.__store!.getState().setActiveTab(id), ids.Solo)
  voice.reads('session-Kid')
  await expect.poll(() => lit(page)).toEqual(['side Kid', 'strip Opener'])
  await shot('handoff-open')
  await card.locator('[data-handoff-fold]').click()
  await expect.poll(() => lit(page)).toEqual(['side Opener', 'strip Opener'])
  await shot('handoff-folded')
  await page.locator('[data-handoff-toggle]').click()
  await expect.poll(() => lit(page)).toContain('list Kid')
  await shot('handoff-list')
  await page.keyboard.press('Escape')

  await page
    .locator('[data-tab-strip-slot]')
    .filter({ hasText: 'Opener' })
    .click({ button: 'right' })
  await page.getByRole('menuitem', { name: /Gruba ekle/ }).hover()
  await page.getByRole('menuitem', { name: /Yeni grup/ }).click()
  await page.keyboard.type('Hatalar')
  await page.keyboard.press('Enter')
  await page.evaluate((id) => window.__store!.getState().setActiveTab(id), ids.Solo)
  await page.locator('[data-tab-strip-scroller] [data-bundle-label] button').click()
  await card.locator('[data-pv-bundle-name] button').click()
  await expect.poll(() => lit(page)).toEqual(['side-group Hatalar', 'strip-group Hatalar'])
  await shot('group-closed')

  // A reply that is never taken back goes out by itself.
  voice.reads('session-Solo', '', 2)
  await expect.poll(() => lit(page)).toEqual(['side Solo', 'strip Solo'])
  await expect.poll(() => lit(page), { timeout: 5_000 }).toEqual([])
})

test('a paired Mac lights the tab of the other Mac', async ({ orcaPage: host }, testInfo) => {
  // Two apps start and pair.
  test.setTimeout(300_000)
  await openSessions(host, ['Solo', 'Other'])
  const worktreeId = await waitForActiveWorktree(host)
  const offer = await createRuntimeDesktopPairingOffer(host)
  const client = await launchPairedElectronClient(offer, testInfo, 'speaking-tab')
  try {
    const { page } = client
    const known = (): Promise<boolean> =>
      page.evaluate(
        (id) =>
          Object.values(window.__store!.getState().worktreesByRepo)
            .flat()
            .some((row) => row.id === id),
        worktreeId
      )
    await expect.poll(known, { timeout: 60_000 }).toBe(true)
    await page.evaluate(
      async ({ id, on, settings }) => {
        // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: as above.
        await window.__store!.getState().updateSettings(settings as never)
        window.__store!.getState().setActiveWorktree(id, on)
      },
      { id: worktreeId, on: `runtime:${client.environmentId}` as const, settings }
    )
    const row = page.locator('[data-pv-card] [data-pv-row]').filter({ hasText: 'Solo' })
    await expect(row).toHaveCount(1, { timeout: 60_000 })
    const hostTab = await host.evaluate(
      (id) =>
        window.__store!.getState().unifiedTabsByWorktree[id]!.find((t) => t.customLabel === 'Solo')!
          .entityId,
      worktreeId
    )
    const voice = await voiceOf(client.app)
    voice.reads('session-unknown', hostTab)
    await expect.poll(() => lit(page)).toEqual(['side Solo', 'strip Solo'])
    await page.screenshot({ path: testInfo.outputPath('paired.png') })
    // The voice comes out of the other Mac only.
    expect(await lit(host)).toEqual([])
    voice.ends()
    await expect.poll(() => lit(page)).toEqual([])
  } finally {
    await client.dispose()
  }
})
