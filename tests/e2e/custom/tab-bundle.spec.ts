// Fork: tab groups. Joining and leaving by drag, moving a group by its label, closing it, the menu, a restart-proof record.
import { expect, type Page } from '@stablyai/playwright-test'
import { test } from '../desktop/electron-fixtures/orca-app'
import { waitForActiveTerminalManager } from '../terminal/layout/terminal-pane-operations'
import { waitForActiveWorktree, waitForSessionReady } from '../desktop/renderer-probes/store'
import {
  createRuntimeDesktopPairingOffer,
  launchPairedElectronClient
} from '../remote/paired-runtime/client-hosts/paired-electron-client'

/** The strip left to right: `[label]` for a group's name, `*` after a tab that carries a group's color. */
const strip = (page: Page): Promise<string> =>
  page.locator('[data-tab-strip-scroller]').evaluate((scroller) =>
    [...scroller.children]
      .flatMap((child) => {
        if (!(child instanceof HTMLElement)) {
          return []
        }
        if (child.dataset.bundleLabel) {
          return [`[${child.textContent}]`]
        }
        const title = child.querySelector('[data-tab-title]')?.getAttribute('data-tab-title')
        return title ? [`${title}${'bundleMember' in child.dataset ? '*' : ''}`] : []
      })
      .join(' ')
  )

const tab = (page: Page, name: string) =>
  page.locator(`[data-tab-strip-slot]:has([data-tab-title="${name}"])`)
const label = (page: Page, name: string) =>
  page.locator('[data-bundle-label]').filter({ hasText: name })

type Spot = { of: ReturnType<typeof tab>; at: number }

async function drag(
  page: Page,
  from: ReturnType<typeof tab>,
  to: Spot,
  shot?: string
): Promise<void> {
  const a = (await from.boundingBox())!
  const b = (await to.of.boundingBox())!
  const y = a.y + a.height / 2
  await page.mouse.move(a.x + a.width / 3, y)
  await page.mouse.down()
  await page.mouse.move(a.x + a.width / 3 + 20, y, { steps: 4 })
  await page.mouse.move(b.x + b.width * to.at, y, { steps: 8 })
  if (shot) {
    await page.screenshot({ path: test.info().outputPath(shot) })
  }
  await page.mouse.up()
  // dnd-kit swallows clicks for 50 ms after a drop.
  await page.waitForTimeout(100)
}

async function pick(page: Page, on: ReturnType<typeof tab>, ...items: RegExp[]): Promise<void> {
  await on.click({ button: 'right' })
  for (const item of items) {
    await page.getByRole('menuitem', { name: item }).click()
  }
}

/** Fills the open worktree's strip with terminals named after these letters. */
async function openNamed(page: Page, names: string): Promise<string> {
  await waitForSessionReady(page)
  const worktreeId = await waitForActiveWorktree(page)
  await waitForActiveTerminalManager(page)
  await page.evaluate(
    ({ id, more }) => {
      for (let i = 0; i < more; i += 1) {
        window.__store!.getState().createTab(id)
      }
    },
    { id: worktreeId, more: names.length - 1 }
  )
  await expect.poll(() => tabCount(page, worktreeId)).toBe(names.length)
  await page.evaluate(
    ({ id, letters }) => {
      const state = window.__store!.getState()
      const tabs = new Map(state.unifiedTabsByWorktree[id]!.map((t) => [t.id, t.entityId]))
      state.groupsByWorktree[id]![0].tabOrder.forEach((tabId, i) =>
        state.setTabCustomTitle(tabs.get(tabId)!, letters[i])
      )
    },
    { id: worktreeId, letters: names }
  )
  await expect.poll(() => strip(page)).toBe([...names].join(' '))
  return worktreeId
}

const tabCount = (page: Page, worktreeId: string): Promise<number> =>
  page.evaluate((id) => window.__store!.getState().unifiedTabsByWorktree[id]!.length, worktreeId)

test('tabs join, leave and move in groups', async ({ orcaPage: page }) => {
  test.setTimeout(180_000)
  const worktreeId = await openNamed(page, 'ABCDE')
  const shows = (text: string): Promise<void> => expect.poll(() => strip(page)).toBe(text)
  const stored = (): Promise<string> =>
    page.evaluate((id) => {
      const state = window.__store!.getState()
      const names = new Map(state.unifiedTabsByWorktree[id]!.map((t) => [t.id, t.customLabel]))
      return state.groupsByWorktree[id]![0].tabOrder.map((t) => names.get(t)).join(' ')
    }, worktreeId)

  // The menu starts a group and its name opens for typing.
  await pick(page, tab(page, 'B'), /Gruba ekle/, /Yeni grup/)
  await expect(page.getByLabel('Grup adı')).toBeFocused()
  await page.getByLabel('Grup adı').fill('Hatalar')
  await page.keyboard.press('Enter')
  await shows('A [Hatalar] B* C D E')
  // A tab from further away comes to its group.
  await pick(page, tab(page, 'D'), /Gruba ekle/, /Hatalar/)
  await shows('A [Hatalar] B* D* C E')
  await expect.poll(stored).toBe('A B D C E')

  // Between two of its tabs joins.
  await drag(page, tab(page, 'E'), { of: tab(page, 'D'), at: 0.2 }, 'inside.png')
  await shows('A [Hatalar] B* E* D* C')
  // Its end stays outside.
  await drag(page, tab(page, 'A'), { of: tab(page, 'D'), at: 0.8 }, 'edge.png')
  await shows('[Hatalar] B* E* D* A C')
  // Outside its line leaves; next to its own group too, where the order stays the same.
  await drag(page, tab(page, 'D'), { of: tab(page, 'A'), at: 0.2 })
  await shows('[Hatalar] B* E* D A C')
  // On the name joins.
  await drag(page, tab(page, 'C'), { of: label(page, 'Hatalar'), at: 0.5 }, 'label.png')
  await shows('[Hatalar] C* B* E* D A')

  // Escape takes a drag back.
  const d = (await tab(page, 'D').boundingBox())!
  const b = (await tab(page, 'B').boundingBox())!
  await page.mouse.move(d.x + 30, d.y + d.height / 2)
  await page.mouse.down()
  await page.mouse.move(b.x + 10, b.y + b.height / 2, { steps: 8 })
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await shows('[Hatalar] C* B* E* D A')

  // A second group; the name moves a whole group, never into the other one.
  await pick(page, tab(page, 'A'), /Gruba ekle/, /Yeni grup/)
  await page.getByLabel('Grup adı').fill('Tasarım')
  await page.keyboard.press('Enter')
  await shows('[Hatalar] C* B* E* D [Tasarım] A*')
  await drag(
    page,
    label(page, 'Tasarım').locator('button'),
    { of: tab(page, 'C'), at: 0.4 },
    'move.png'
  )
  await shows('[Tasarım] A* [Hatalar] C* B* E* D')
  await expect.poll(stored).toBe('A C B E D')

  // Closed, only the open tab stays beside the name, then the number alone.
  await tab(page, 'B').click()
  await label(page, 'Hatalar').click()
  await shows('[Tasarım] A* [Hatalar3] B* D')
  await tab(page, 'D').click()
  await shows('[Tasarım] A* [Hatalar3] D')
  await page.screenshot({ path: test.info().outputPath('closed.png') })
  // A tab dropped after a closed group stays out of it, on its name goes in.
  await drag(page, tab(page, 'A'), { of: label(page, 'Hatalar'), at: 0.95 })
  await shows('[Hatalar3] A D')
  await drag(page, tab(page, 'A'), { of: label(page, 'Hatalar'), at: 0.5 })
  await expect.poll(() => strip(page)).toMatch(/^\[Hatalar4\]( A\*)? D$/)
  await label(page, 'Hatalar').click()
  await shows('[Hatalar] A* C* B* E* D')

  // Out by the menu, then the group is dissolved and its tabs stay.
  await pick(page, tab(page, 'C'), /Gruptan çıkar/)
  await expect.poll(() => strip(page)).toMatch(/\[Hatalar\] A\* B\* E\*/)
  await page.screenshot({ path: test.info().outputPath('open.png') })
  // Sent to another workspace it leaves its group, which stays with the rest.
  await pick(page, tab(page, 'B'), /Move to Workspace|Çalışma Alanına Taşı/)
  await page.getByRole('dialog').getByRole('option').first().click()
  await expect.poll(() => tabCount(page, worktreeId)).toBe(4)
  await expect.poll(() => strip(page)).toMatch(/B(?!\*)/)
  expect(await strip(page)).not.toContain('Hatalar')
  await page.evaluate((id) => window.__store!.getState().setActiveWorktree(id), worktreeId)
  await expect.poll(() => strip(page)).toMatch(/\[Hatalar\] A\* E\*/)
  await pick(page, label(page, 'Hatalar'), /Grubu çöz/)
  await expect.poll(() => strip(page)).not.toContain('[')
})

test('a paired Mac shows the groups and follows a change', async ({ orcaPage: host }, testInfo) => {
  test.setTimeout(300_000)
  const worktreeId = await openNamed(host, 'ABC')
  await host.evaluate(() => {
    const off = { customFeatures: { enabled: { 'desktop-relay-pairing': false } } }
    return window.__store!.getState().updateSettings(off)
  })
  await pick(host, tab(host, 'B'), /Gruba ekle/, /Yeni grup/)
  await host.getByLabel('Grup adı').fill('Hatalar')
  await host.keyboard.press('Enter')
  const offer = await createRuntimeDesktopPairingOffer(host)
  const client = await launchPairedElectronClient(offer, testInfo, 'tab-bundle')
  try {
    const { page } = client
    const hostId = `runtime:${client.environmentId}` as const
    const known = (): Promise<boolean> =>
      page.evaluate(
        (id) =>
          Object.values(window.__store!.getState().worktreesByRepo)
            .flat()
            .some((row) => row.id === id),
        worktreeId
      )
    await expect.poll(known, { timeout: 60_000 }).toBe(true)
    await page.evaluate(({ id, on }) => window.__store!.getState().setActiveWorktree(id, on), {
      id: worktreeId,
      on: hostId
    })
    await expect.poll(() => strip(page), { timeout: 60_000 }).toBe('A [Hatalar] B* C')
    await pick(host, tab(host, 'C'), /Gruba ekle/, /Hatalar/)
    await expect.poll(() => strip(page), { timeout: 30_000 }).toBe('A [Hatalar] B* C*')
    await tab(page, 'A').click()
    await label(page, 'Hatalar').click()
    await expect.poll(() => strip(page)).toBe('A [Hatalar2]')
    await page.screenshot({ path: testInfo.outputPath('paired.png') })
    // Closing it here leaves it open where the tabs live.
    await expect.poll(() => strip(host)).toBe('A [Hatalar] B* C*')
    await label(page, 'Hatalar').click()

    // Every change made here lands where the tabs live.
    const both = async (text: string): Promise<void> => {
      await expect.poll(() => strip(page), { timeout: 15_000 }).toBe(text)
      await expect.poll(() => strip(host), { timeout: 15_000 }).toBe(text)
      // Past the time this window draws its own edit, the host's rows say the same.
      await page.waitForTimeout(3_500)
      expect(await strip(page)).toBe(text)
    }
    await pick(page, tab(page, 'A'), /Gruba ekle/, /Yeni grup/)
    await expect(page.getByLabel('Grup adı')).toBeFocused()
    await page.getByLabel('Grup adı').fill('Tasarım')
    await page.keyboard.press('Enter')
    await both('[Tasarım] A* [Hatalar] B* C*')
    await drag(page, tab(page, 'C'), { of: label(page, 'Tasarım'), at: 0.5 }, 'paired-label.png')
    await both('[Tasarım] C* A* [Hatalar] B*')
    await drag(page, tab(page, 'B'), { of: tab(page, 'A'), at: 0.2 }, 'paired-inside.png')
    // Its last tab gone, the other group goes too.
    await both('[Tasarım] C* B* A*')
    await pick(page, tab(page, 'B'), /Gruptan çıkar/)
    await both('[Tasarım] C* A* B')
    await drag(page, label(page, 'Tasarım').locator('button'), { of: tab(page, 'B'), at: 0.8 })
    await both('B [Tasarım] C* A*')
    await label(page, 'Tasarım').click({ button: 'right' })
    await page.getByRole('menuitem', { name: /green|yeşil/i }).click()
    const color = (on: Page): Promise<string> =>
      label(on, 'Tasarım').evaluate((el) => el.style.getPropertyValue('--bundle-color'))
    await expect.poll(() => color(host)).toBe('#22c55e')
    await page.keyboard.press('Escape')
    await page.screenshot({ path: testInfo.outputPath('paired-edited.png') })
    await pick(page, label(page, 'Tasarım'), /Grubu çöz/)
    await both('B C A')
  } finally {
    await client.dispose()
  }
})
