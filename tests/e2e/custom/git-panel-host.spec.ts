// Fork: the Git panel of a project on a paired Mac shows and commits in that Mac's repository.
// It runs the real plugin; name another copy with GIT_PANEL_PLUGIN.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, type Page } from '@stablyai/playwright-test'
import { test } from '../desktop/electron-fixtures/orca-app'
import { waitForSessionReady } from '../desktop/renderer-probes/store'
import {
  createRuntimeDesktopPairingOffer,
  launchPairedElectronClient
} from '../remote/paired-runtime/client-hosts/paired-electron-client'

function installedPlugin(): string | null {
  const root = path.join(
    os.userInfo().homedir,
    'Library/Application Support/orca/plugins/local.git-panel'
  )
  const version = existsSync(root)
    ? readdirSync(root).find((name) => existsSync(path.join(root, name, 'orca-plugin.json')))
    : undefined
  return version ? path.join(root, version) : null
}

const PLUGIN_DIR = process.env.GIT_PANEL_PLUGIN ?? installedPlugin()

const git = (repo: string, ...args: string[]): string =>
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], {
    cwd: repo,
    encoding: 'utf8'
  })

/** Both are on `main`, as every real project is, so a name alone cannot tell them apart. */
function repository(root: string, name: string): string {
  const repo = path.join(root, name)
  mkdirSync(repo, { recursive: true })
  git(repo, 'init', '-q', '-b', 'main')
  git(repo, 'config', 'user.name', 't')
  git(repo, 'config', 'user.email', 't@example.com')
  writeFileSync(path.join(repo, `${name}.txt`), 'one\n')
  git(repo, 'add', '.')
  git(repo, 'commit', '-q', '-m', 'first')
  writeFileSync(path.join(repo, `${name}.txt`), 'two\n')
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

const installPlugin = (page: Page, dir: string): Promise<`plugin:${string}`> =>
  page.evaluate(async (target) => {
    const installed = await window.api.plugins.install({ kind: 'local-path', path: target })
    if (!installed.ok) {
      throw new Error(JSON.stringify(installed))
    }
    const plugin = (await window.api.plugins.list()).find((entry) => entry.name === 'Hay Git')!
    await window.api.plugins.consent({
      pluginKey: plugin.pluginKey,
      reviewedFingerprint: plugin.consentFingerprint!,
      decision: 'approve'
    })
    return plugin.panels.find((panel) => panel.id === 'commit')!.tabKey
  }, dir)

/** Runs in the shown Git panel's own page. */
const inPanel = (page: Page, code: string): Promise<unknown> =>
  page.evaluate((script) => {
    const guest = document.querySelector<
      HTMLElement & { executeJavaScript?: (code: string) => Promise<unknown> }
    >('[data-plugin-panel-surface] webview')
    return guest?.executeJavaScript?.(script).catch(() => null) ?? null
  }, code)

const shownRoot = (page: Page): Promise<unknown> => inPanel(page, 'window.Git?.repo?.root ?? null')

test('the Git panel works in the repository of the paired Mac', async ({ orcaPage }, testInfo) => {
  test.skip(!PLUGIN_DIR, 'the Git panel plugin is not installed on this Mac')
  test.setTimeout(300_000)
  await waitForSessionReady(orcaPage)
  const root = mkdtempSync(path.join(realTmp(), 'orca-git-host-'))
  const [first, second, here] = ['first', 'second', 'here'].map((name) => repository(root, name))
  await addRepo(orcaPage, first)
  await addRepo(orcaPage, second)
  await installPlugin(orcaPage, PLUGIN_DIR!)
  await orcaPage.evaluate(() => {
    const off = { customFeatures: { enabled: { 'desktop-relay-pairing': false } } }
    return window.__store!.getState().updateSettings(off)
  })
  const offer = await createRuntimeDesktopPairingOffer(orcaPage)
  const client = await launchPairedElectronClient(offer, testInfo, 'git-host')
  try {
    const { page } = client
    await addRepo(page, here)
    const tabKey = await installPlugin(page, PLUGIN_DIR!)
    const show = async (repo: string, environmentId: string | null): Promise<void> => {
      const find = (target: { repo: string; hostId: string | null }): string | null =>
        Object.values(window.__store!.getState().worktreesByRepo)
          .flat()
          .find((row) => row.path === target.repo)?.id ?? null
      const target = { repo, hostId: environmentId ? (`runtime:${environmentId}` as const) : null }
      await expect.poll(() => page.evaluate(find, target), { timeout: 60_000 }).not.toBeNull()
      const id = (await page.evaluate(find, target))!
      await page.evaluate(
        ({ worktreeId, hostId, tab }) => {
          const state = window.__store!.getState()
          state.setActiveWorktree(worktreeId, hostId ?? 'local')
          state.setRightSidebarTab(tab)
          state.setRightSidebarOpen(true)
        },
        { worktreeId: id, hostId: target.hostId, tab: tabKey }
      )
    }

    await show(first, client.environmentId)
    await expect.poll(() => shownRoot(page), { timeout: 60_000 }).toBe(first)
    await page.screenshot({ path: testInfo.outputPath('paired-mac.png') })

    // Another project of the same Mac, without a new page.
    await show(second, client.environmentId)
    await expect.poll(() => shownRoot(page), { timeout: 30_000 }).toBe(second)

    // An empty poll is held 25 s, past the 15 s a remote call gets by default: it must not read as a lost link.
    await inPanel(
      page,
      "window.__links = []; window.Git.backend.on('connection', (c) => window.__links.push(c.state)); null"
    )
    await page.waitForTimeout(32_000)
    expect(await inPanel(page, 'window.__links')).toEqual([])
    await inPanel(
      page,
      `window.Git.backend.call('commit.editMessage', ${JSON.stringify({ repo: second, id: 'HEAD', message: 'from the other Mac' })}).then(() => null)`
    )
    const subject = (repo: string): string => git(repo, 'log', '-1', '--format=%s').trim()
    await expect.poll(() => subject(second)).toBe('from the other Mac')
    expect([subject(first), subject(here)]).toEqual(['first', 'first'])
    await page.screenshot({ path: testInfo.outputPath('paired-mac-second.png') })

    // This Mac's own project goes back to this Mac's Git.
    await show(here, null)
    await expect.poll(() => shownRoot(page), { timeout: 60_000 }).toBe(here)
    await page.screenshot({ path: testInfo.outputPath('this-mac.png') })
  } finally {
    await client.dispose()
    rmSync(root, { recursive: true, force: true })
  }
})

/** Git and Orca name the resolved folder; macOS links /var to /private/var. */
function realTmp(): string {
  return execFileSync('/bin/pwd', ['-P'], { cwd: os.tmpdir(), encoding: 'utf8' }).trim()
}
