// Fork: a repository open on two Macs lists each Mac's sessions under its own header, and picking a host shows
// only that host.
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, type Page } from '@stablyai/playwright-test'
import { test } from '../desktop/electron-fixtures/orca-app'
import { waitForSessionReady } from '../desktop/renderer-probes/store'
import {
  createRuntimeDesktopPairingOffer,
  launchPairedElectronClient
} from '../remote/paired-runtime/client-hosts/paired-electron-client'

function checkout(root: string, mac: string): string {
  const repo = path.join(root, mac, 'shared')
  mkdirSync(repo, { recursive: true })
  const git = (...args: string[]): void => {
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], {
      cwd: repo
    })
  }
  git('init', '-q', '-b', 'main')
  git('commit', '-q', '--allow-empty', '-m', 'first')
  git('remote', 'add', 'origin', 'https://github.com/orca-e2e/shared.git')
  return repo
}

const addRepo = (page: Page, repoPath: string): Promise<void> =>
  page.evaluate(async (target) => {
    const result = await window.api.repos.add({ path: target })
    if ('error' in result) {
      throw new Error(result.error)
    }
    await window.__store!.getState().fetchRepos({ runtimeEnvironmentId: null, throwOnError: true })
  }, repoPath)

const shownHosts = (page: Page): Promise<readonly string[] | null> =>
  page.evaluate(() => window.__store!.getState().visibleWorkspaceHostIds)

test('a repository on two Macs shows both, and picking a host shows one', async ({
  orcaPage
}, testInfo) => {
  test.setTimeout(300_000)
  await waitForSessionReady(orcaPage)
  const root = mkdtempSync(path.join(os.tmpdir(), 'orca-two-host-'))
  await addRepo(orcaPage, checkout(root, 'host'))
  // The isolated host has no Relay account, so it pairs over loopback.
  await orcaPage.evaluate(() => {
    const off = { customFeatures: { enabled: { 'desktop-relay-pairing': false } } }
    return window.__store!.getState().updateSettings(off)
  })
  const offer = await createRuntimeDesktopPairingOffer(orcaPage)
  const client = await launchPairedElectronClient(offer, testInfo, 'two-host')
  try {
    const { page } = client
    await addRepo(page, checkout(root, 'client'))
    await page.evaluate(() => {
      const view = { customProjectView: true }
      return window.__store!.getState().updateSettings(view)
    })
    await page.evaluate(() => window.__store!.getState().setWorkspaceHostScope('all'))
    const headers = page.locator('[data-repo-header-id]').filter({ hasText: 'shared' })
    await expect(headers).toHaveCount(2, { timeout: 60_000 })
    // This Mac's projects come first, one line parts them from the other Mac's.
    const line = page.locator('[data-pv-host-line]')
    await expect(line).toHaveCount(1)
    await expect(headers.first()).toContainText(/Yerel Mac|Local Mac/)
    const tops = await Promise.all(
      [headers.first(), line, headers.last()].map(async (it) => (await it.boundingBox())?.y ?? -1)
    )
    expect(tops).toEqual([...tops].sort((a, b) => a - b))
    // The line makes its header taller; the rows below must move down with it. Every header runs 3.5px over.
    const overlap = (): Promise<number> =>
      page.locator('[data-worktree-virtual-row]').evaluateAll((rows) => {
        const boxes = rows.map((row) => row.getBoundingClientRect()).sort((x, y) => x.top - y.top)
        return Math.max(0, ...boxes.slice(1).map((box, i) => boxes[i].bottom - box.top))
      })
    await expect.poll(overlap).toBeLessThan(4)
    await page.screenshot({ path: testInfo.outputPath('all-hosts.png') })

    const pick = async (name: RegExp): Promise<void> => {
      await page
        .getByRole('button', { name: /Çalışma alanı seçenekleri|Workspace options/ })
        .click()
      await page.getByRole('menuitem', { name: /Host/ }).click()
      await page.getByRole('menuitemcheckbox', { name }).click()
      await page.keyboard.press('Escape')
      await page.keyboard.press('Escape')
    }
    await page.evaluate(
      (id) => window.__store!.getState().setWorkspaceHostScope(`runtime:${id}`),
      client.environmentId
    )
    await expect(headers).toHaveCount(1)
    await expect(line).toHaveCount(0)
    await pick(/^(Yerel Mac|Local Mac)/)
    await expect.poll(() => shownHosts(page)).toEqual(['local'])
    await expect(headers).toHaveCount(1)
    await pick(/^(Tüm host|All hosts)/)
    await expect.poll(() => shownHosts(page)).toBeNull()
    await expect(headers).toHaveCount(2)
  } finally {
    await client.dispose()
    rmSync(root, { recursive: true, force: true })
  }
})
