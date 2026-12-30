// Fork: tab groups. Joining and leaving by drag, moving a group by its label, closing it, the menu, a restart-proof record.
import { createServer } from 'node:http'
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
  // Either half of its only tab is inside; back over the line it leaves.
  await drag(page, tab(page, 'C'), { of: tab(page, 'B'), at: 0.8 }, 'only-tab.png')
  await shows('A [Hatalar] B* C* D E')
  await drag(page, tab(page, 'C'), { of: tab(page, 'D'), at: 0.2 })
  await shows('A [Hatalar] B* C D E')
  // A tab from further away comes to its group.
  await pick(page, tab(page, 'D'), /Gruba ekle/, /Hatalar/)
  await shows('A [Hatalar] B* D* C E')
  await expect.poll(stored).toBe('A B D C E')

  // Between two of its tabs joins.
  await drag(page, tab(page, 'E'), { of: tab(page, 'D'), at: 0.2 }, 'inside.png')
  await shows('A [Hatalar] B* E* D* C')
  // Its last tab is inside to the end.
  await drag(page, tab(page, 'A'), { of: tab(page, 'D'), at: 0.8 }, 'edge.png')
  await shows('[Hatalar] B* E* D* A* C')
  await drag(page, tab(page, 'A'), { of: tab(page, 'C'), at: 0.2 })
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

/** The project's card top to bottom: `[name]`, `*` for a tab in a group, `>` for a handoff under its opener. */
const side = (page: Page): Promise<string> =>
  page.locator('[data-pv-card]').evaluate((card) =>
    [...card.querySelectorAll('[data-pv-bundle-name], [data-pv-tab]')]
      .map((part) => {
        const text = part.querySelector('.truncate')?.firstChild?.textContent ?? ''
        const count = part.querySelector('.tabular-nums')?.textContent ?? ''
        if (part.hasAttribute('data-pv-bundle-name')) {
          return `[${text}${count}]`
        }
        const under = part.closest('[data-pv-handoff]') ? '>' : ''
        return `${under}${text}${part.closest('[data-pv-bundle]') ? '*' : ''}`
      })
      .join(' ')
  )

const row = (page: Page, name: string) =>
  page
    .locator('[data-pv-card] [data-pv-tab]')
    .filter({ has: page.locator('.truncate', { hasText: new RegExp(`^${name}`) }) })
const groupName = (page: Page, name: string) =>
  page.locator('[data-pv-bundle-name]').filter({ hasText: name })

async function lift(page: Page, from: ReturnType<typeof row>, to: Spot): Promise<void> {
  const a = (await from.boundingBox())!
  const b = (await to.of.boundingBox())!
  const x = a.x + 40
  await page.mouse.move(x, a.y + a.height / 2)
  await page.mouse.down()
  await page.mouse.move(x, a.y + a.height / 2 + 10, { steps: 4 })
  await page.mouse.move(x, b.y + b.height * to.at, { steps: 8 })
}

async function dragRow(
  page: Page,
  from: ReturnType<typeof row>,
  to: Spot,
  shot?: string
): Promise<void> {
  await lift(page, from, to)
  if (shot) {
    await page.screenshot({ path: test.info().outputPath(shot) })
  }
  await page.mouse.up()
  await page.waitForTimeout(100)
}

const projectView = (page: Page): Promise<void> =>
  page.evaluate(() => {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the fork's switch is a real setting that Orca's own type does not list.
    const view = { customProjectView: true } as never
    return window.__store!.getState().updateSettings(view)
  })

test('the sidebar draws the same groups and moves its rows', async ({ orcaPage: page }) => {
  test.setTimeout(240_000)
  const worktreeId = await openNamed(page, 'ABCDE')
  await projectView(page)
  /** The sidebar, and the strip with it. */
  const both = async (text: string, onStrip = text): Promise<void> => {
    await expect.poll(() => side(page)).toBe(text)
    await expect.poll(() => strip(page)).toBe(onStrip)
  }
  await both('A B C D E')

  // Plain rows change places.
  await dragRow(page, row(page, 'E'), { of: row(page, 'B'), at: 0.2 }, 'side-plain.png')
  await both('A E B C D')
  await dragRow(page, row(page, 'E'), { of: row(page, 'D'), at: 0.8 })
  await both('A B C D E')

  // The row's menu starts a group, named in the sidebar.
  await pick(page, row(page, 'B'), /Gruba ekle/, /Yeni grup/)
  await expect(page.locator('[data-pv-card]').getByLabel('Grup adı')).toBeFocused()
  await page.keyboard.type('Hatalar')
  await page.keyboard.press('Enter')
  await both('A [Hatalar] B* C D E')
  await page.screenshot({ path: test.info().outputPath('side-group.png') })

  // Either half of a member is inside; the name's middle too, its upper edge is before the group.
  await dragRow(page, row(page, 'D'), { of: row(page, 'B'), at: 0.8 }, 'side-inside.png')
  await both('A [Hatalar] B* D* C E')
  await dragRow(page, row(page, 'E'), { of: groupName(page, 'Hatalar'), at: 0.6 }, 'side-name.png')
  await both('A [Hatalar] E* B* D* C')
  await dragRow(page, row(page, 'C'), { of: groupName(page, 'Hatalar'), at: 0.05 })
  await both('A C [Hatalar] E* B* D*')
  // Under the last group is out of it, even where the order stays.
  await dragRow(page, row(page, 'D'), { of: row(page, 'D'), at: 1.5 }, 'side-out.png')
  await both('A C [Hatalar] E* B* D')

  // Escape takes it back, and so does a release far beside the card.
  await lift(page, row(page, 'A'), { of: row(page, 'B'), at: 0.8 })
  await expect(page.locator('[data-pv-drop-line]')).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-pv-drop-line], [data-pv-held]')).toHaveCount(0)
  await page.mouse.up()
  await lift(page, row(page, 'A'), { of: row(page, 'B'), at: 0.8 })
  await page.mouse.move(900, 400)
  await page.mouse.up()
  await page.waitForTimeout(100)
  await both('A C [Hatalar] E* B* D')

  // A second group; a name moves its whole group, never into the other one.
  await pick(page, row(page, 'A'), /Gruba ekle/, /Yeni grup/)
  await page.keyboard.type('Tasarım')
  await page.keyboard.press('Enter')
  await both('[Tasarım] A* C [Hatalar] E* B* D')
  await dragRow(
    page,
    groupName(page, 'Hatalar'),
    { of: groupName(page, 'Tasarım'), at: 0.5 },
    'side-move.png'
  )
  await both('[Hatalar] E* B* [Tasarım] A* C D')

  // Closed: the row he is in stays, the rest is a number; a drop on the name goes in.
  // The strip's own group stays open.
  await row(page, 'B').click()
  await groupName(page, 'Hatalar').click()
  await both('[Hatalar2] B* [Tasarım] A* C D', '[Hatalar] E* B* [Tasarım] A* C D')
  await row(page, 'D').click()
  await both('[Hatalar2] [Tasarım] A* C D', '[Hatalar] E* B* [Tasarım] A* C D')
  await page.screenshot({ path: test.info().outputPath('side-closed.png') })
  await dragRow(page, row(page, 'C'), { of: groupName(page, 'Hatalar'), at: 0.5 }, 'side-lit.png')
  await both('[Hatalar3] [Tasarım] A* D', '[Hatalar] C* E* B* [Tasarım] A* D')
  await dragRow(page, row(page, 'D'), { of: groupName(page, 'Hatalar'), at: 0.95 })
  await both('[Hatalar3] D [Tasarım] A*', '[Hatalar] C* E* B* D [Tasarım] A*')
  await groupName(page, 'Hatalar').click()
  await both('[Hatalar] C* E* B* D [Tasarım] A*')
  const onStrip = page.locator('[data-tab-strip-scroller] [data-bundle-label]', {
    hasText: 'Hatalar'
  })
  await onStrip.click()
  await both('[Hatalar] C* E* B* D [Tasarım] A*', '[Hatalar3] D [Tasarım] A*')
  await onStrip.click()
  await both('[Hatalar] C* E* B* D [Tasarım] A*')
  await pick(page, row(page, 'C'), /Gruptan çıkar/)
  await expect.poll(() => side(page)).toMatch(/\[Hatalar\] E\* B\*/)
  await pick(page, groupName(page, 'Hatalar'), /Grubu çöz/)
  await pick(page, groupName(page, 'Tasarım'), /Grubu çöz/)
  await expect.poll(() => side(page)).not.toContain('[')

  // Handoffs: in order under their opener, or away into another group; an agent's row drags as well.
  const ids = await page.evaluate((id) => {
    const s = window.__store!.getState()
    return Object.fromEntries(
      s.unifiedTabsByWorktree[id]!.map((t) => [t.customLabel ?? '', t.entityId])
    )
  }, worktreeId)
  await page.evaluate(
    ([a, b, c]) => window.orcaHandoffLinks!.write({ [b]: a, [c]: a }),
    [ids.A, ids.B, ids.C]
  )
  await expect.poll(() => side(page)).toMatch(/A >[BC] >[BC]/)
  const before = await side(page)
  const [first, second] = before.includes('>B >C') ? ['B', 'C'] : ['C', 'B']
  await dragRow(page, row(page, second), { of: row(page, first), at: 0.2 }, 'side-handoff.png')
  await expect.poll(() => side(page)).toContain(`A >${second} >${first}`)
  // Under an opener that stands in a group they keep their own order, and join nothing by it.
  await pick(page, row(page, 'A'), /Gruba ekle/, /Yeni grup/)
  await page.keyboard.type('Açan')
  await page.keyboard.press('Enter')
  await dragRow(page, row(page, first), { of: row(page, second), at: 0.2 })
  await expect.poll(() => side(page)).toContain(`[Açan] A* >${first}* >${second}*`)
  await pick(page, groupName(page, 'Açan'), /Grubu çöz/)
  await expect.poll(() => side(page)).toContain(`A >${first} >${second}`)
  await pick(page, row(page, 'D'), /Gruba ekle/, /Yeni grup/)
  await page.keyboard.type('Ayrı')
  await page.keyboard.press('Enter')
  await dragRow(page, row(page, 'B'), { of: row(page, 'D'), at: 0.8 })
  await expect.poll(() => side(page)).toMatch(/\[Ayrı\] D\* B\*/)
  await expect.poll(() => strip(page)).toMatch(/\[Ayrı\] D\* B\*/)
  await page.screenshot({ path: test.info().outputPath('side-handoff-away.png') })
  await pick(page, row(page, 'B'), /Gruptan çıkar/)
  await expect.poll(() => side(page)).toMatch(/A (>C )?>B/)

  const leaf = await page.evaluate(
    (id) => window.__store!.getState().terminalLayoutsByTabId[id]?.activeLeafId ?? null,
    ids.D
  )
  await page.evaluate((paneKey) => {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the store fills in the rest of a hook's status.
    const status = { state: 'done', prompt: 'x', agentType: 'claude' } as never
    window.__store!.getState().setAgentStatus(paneKey, status)
  }, `${ids.D}:${leaf}`)
  const agent = page.locator('[data-pv-bundle] .compact-agent-row')
  await expect(agent).toHaveCount(1)
  await pick(page, agent, /Gruba ekle/)
  await page.screenshot({ path: test.info().outputPath('side-agent-menu.png') })
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await dragRow(page, agent, { of: row(page, 'E'), at: 0.8 }, 'side-agent.png')
  await expect.poll(() => side(page)).not.toContain('[')
})

test('pages group and move in their own part of the sidebar', async ({ orcaPage: page }) => {
  test.setTimeout(120_000)
  const worktreeId = await openNamed(page, 'AB')
  await projectView(page)
  const pages = createServer((request, response) => {
    response.setHeader('content-type', 'text/html')
    response.end(`<title>${request.url?.slice(1)}</title>`)
  })
  await new Promise<void>((done) => pages.listen(0, '127.0.0.1', done))
  const address = pages.address()
  const port = typeof address === 'object' ? address?.port : null
  for (const name of ['P', 'Q', 'R']) {
    await page.evaluate(({ id, url }) => window.__store!.getState().createBrowserTab(id, url), {
      id: worktreeId,
      url: `http://127.0.0.1:${port}/${name}`
    })
  }
  await expect.poll(() => side(page)).toBe('A B P Q R')
  await dragRow(page, row(page, 'R'), { of: row(page, 'P'), at: 0.2 })
  await expect.poll(() => side(page)).toBe('A B R P Q')
  await pick(page, row(page, 'P'), /Gruba ekle/, /Yeni grup/)
  await page.keyboard.type('Sayfalar')
  await page.keyboard.press('Enter')
  await dragRow(page, row(page, 'Q'), { of: row(page, 'P'), at: 0.8 }, 'side-pages.png')
  await expect.poll(() => side(page)).toBe('A B R [Sayfalar] P* Q*')
  // Never up among the terminals: the nearest place is the top of the pages.
  await dragRow(page, row(page, 'Q'), { of: row(page, 'A'), at: 0.2 })
  await expect.poll(() => side(page)).toBe('A B Q R [Sayfalar] P*')
  // A group of pages and terminals stands in both parts; its name opens for typing in the one it was asked from.
  await pick(page, row(page, 'A'), /Gruba ekle/, /Sayfalar/)
  await expect.poll(() => side(page)).toBe('[Sayfalar] A* B [Sayfalar] P* Q R')
  await pick(page, groupName(page, 'Sayfalar').last(), /Adı değiştir/)
  await expect(page.locator('[data-pv-card]').getByLabel('Grup adı')).toBeFocused()
  await page.keyboard.type('Karışık')
  await page.keyboard.press('Enter')
  await expect.poll(() => side(page)).toBe('[Karışık] A* B [Karışık] P* Q R')

  // Off, a drag leaves what is saved alone; back on, the group is there. A pinned tab leaves its group.
  const feature = (on: boolean): Promise<void> =>
    page.evaluate((enabled) => {
      const custom = { customFeatures: { enabled: { 'tab-bundle': enabled } } }
      return window.__store!.getState().updateSettings(custom)
    }, on)
  await feature(false)
  await expect.poll(() => side(page)).toMatch(/^A B /)
  await dragRow(page, row(page, 'A'), { of: row(page, 'B'), at: 0.8 })
  await expect.poll(() => side(page)).toMatch(/^B A /)
  await feature(true)
  await expect.poll(() => side(page)).toMatch(/^B \[Karışık\] A\* .*\[Karışık\] P\*/)
  await page.evaluate((id) => {
    const s = window.__store!.getState()
    s.pinTab(s.unifiedTabsByWorktree[id]!.find((t) => t.customLabel === 'A')!.id)
  }, worktreeId)
  await expect.poll(() => side(page)).toBe('A B [Karışık] P* Q R')

  // On a pinned tab is not in the group that follows the pinned ones.
  await pick(page, row(page, 'B'), /Gruba ekle/, /Yeni grup/)
  await page.keyboard.type('İlk')
  await page.keyboard.press('Enter')
  await page.evaluate((id) => {
    const tab = window.__store!.getState().createTab(id)
    window.__store!.getState().setTabCustomTitle(tab.id, 'C')
  }, worktreeId)
  await row(page, 'C').click()
  await expect.poll(() => strip(page)).toBe('A [İlk] B* C')
  await drag(page, tab(page, 'C'), { of: tab(page, 'A'), at: 0.5 })
  await expect.poll(() => strip(page)).toBe('A C [İlk] B*')
  pages.closeAllConnections()
  pages.close()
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
    // From the sidebar too.
    await projectView(page)
    await expect.poll(() => side(page), { timeout: 15_000 }).toBe('B [Tasarım] C* A*')
    await dragRow(page, row(page, 'B'), { of: row(page, 'C'), at: 0.8 }, 'paired-side.png')
    await both('[Tasarım] C* B* A*')
    await dragRow(page, row(page, 'B'), { of: groupName(page, 'Tasarım'), at: 0.05 })
    await both('B [Tasarım] C* A*')
    await expect.poll(() => side(page)).toBe('B [Tasarım] C* A*')
    await pick(page, groupName(page, 'Tasarım'), /Grubu çöz/)
    await both('B C A')
  } finally {
    await client.dispose()
  }
})
