// Fork: × on an opener of a paired Mac closes its handoffs there too, and one ⌘⇧T brings them all back under it.
import { expect, type Page } from '@stablyai/playwright-test'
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

// More than the ten closed terminals a Mac keeps: single entries would push the opener out.
const KIDS = Array.from({ length: 11 }, (_, i) => `Kid ${i + 1}`)
const ALL = ['Other', 'Opener', ...KIDS]

const settings = {
  customProjectView: true,
  skipCloseTerminalWithRunningProcessConfirm: true,
  customFeatures: { enabled: { 'desktop-relay-pairing': false } }
}

const names = (page: Page, worktreeId: string): Promise<string[]> =>
  page.evaluate(
    (id) =>
      (window.__store!.getState().unifiedTabsByWorktree[id] ?? []).flatMap((tab) =>
        tab.contentType === 'terminal' && tab.customLabel ? [tab.customLabel] : []
      ),
    worktreeId
  )

const sorted = async (tabs: Promise<string[]>): Promise<string[]> => (await tabs).toSorted()

test('an opener of a paired Mac closes and comes back with its handoffs', async ({
  orcaPage: host
}, testInfo) => {
  // Two apps start and pair, with thirteen tabs.
  test.setTimeout(300_000)
  await waitForSessionReady(host)
  const worktreeId = await waitForActiveWorktree(host)
  await ensureTerminalVisible(host)
  await host.evaluate(
    async ({ id, all, settings }) => {
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the fork's switches are real settings that Orca's own type does not list.
      await window.__store!.getState().updateSettings(settings as never)
      const ids = all.map((name) => {
        const tab = window.__store!.getState().createTab(id)
        window.__store!.getState().setTabCustomTitle(tab.id, name)
        return tab.id
      })
      const [, opener, ...kids] = ids
      await window.orcaHandoffLinks!.write(Object.fromEntries(kids.map((kid) => [kid, opener])))
    },
    { id: worktreeId, all: ALL, settings }
  )
  const offer = await createRuntimeDesktopPairingOffer(host)
  const client = await launchPairedElectronClient(offer, testInfo, 'handoff-paired-close')
  try {
    const { page } = client
    await expect
      .poll(
        () =>
          page.evaluate(
            (id) =>
              Object.values(window.__store!.getState().worktreesByRepo)
                .flat()
                .some((row) => row.id === id),
            worktreeId
          ),
        { timeout: 60_000 }
      )
      .toBe(true)
    await page.evaluate(
      async ({ id, on, settings }) => {
        // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: as above.
        await window.__store!.getState().updateSettings(settings as never)
        window.__store!.getState().setActiveWorktree(id, on)
      },
      { id: worktreeId, on: `runtime:${client.environmentId}` as const, settings }
    )
    const branch = page.locator('[data-pv-card] [data-pv-handoff]')
    await expect(branch).toHaveCount(KIDS.length, { timeout: 60_000 })
    await page.screenshot({ path: testInfo.outputPath('1-open.png') })

    const row = page.locator('[data-pv-row]').filter({ hasText: 'Opener' })
    await row.hover()
    await row.getByRole('button', { name: 'Terminali kapat' }).click()
    await expect.poll(() => names(page, worktreeId)).not.toContain('Opener')
    await expect
      .poll(async () => (await names(page, worktreeId)).filter((name) => name !== 'Other'))
      .toEqual([])
    await expect
      .poll(async () => (await names(host, worktreeId)).filter((name) => ALL.includes(name)))
      .toEqual(['Other'])
    await page.screenshot({ path: testInfo.outputPath('2-closed.png') })

    await page.locator('[data-pv-card]').getByText('Other').click()
    await page.keyboard.press('Meta+Shift+T')
    await expect(branch).toHaveCount(KIDS.length, { timeout: 60_000 })
    expect(await sorted(names(host, worktreeId))).toEqual(expect.arrayContaining(ALL.toSorted()))
    // In their old order, and the opener is the one in front.
    await expect(branch).toHaveText(KIDS.map((name) => new RegExp(`${name}(?!\\d)`)))
    expect(
      await page.evaluate(() => {
        const state = window.__store!.getState()
        return Object.values(state.unifiedTabsByWorktree)
          .flat()
          .find((tab) => tab.entityId === state.activeTabId)?.customLabel
      })
    ).toBe('Opener')
    await page.screenshot({ path: testInfo.outputPath('3-reopened.png') })
  } finally {
    await client.dispose()
  }
})
