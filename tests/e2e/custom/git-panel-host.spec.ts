// Fork: the Git panel of a project on a paired Mac shows and commits in that Mac's repository.
// It runs the real plugin; name another copy with GIT_PANEL_PLUGIN.
import { execFileSync } from 'node:child_process'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync
} from 'node:fs'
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

/** Reports one conversation for the pane it runs in, then waits. */
function fakeClaude(dir: string, name: string, session: string, transcript: string): string {
  const command = path.join(dir, name, 'claude')
  mkdirSync(path.dirname(command))
  const payload = (event: string): string =>
    JSON.stringify({
      session_id: session,
      transcript_path: transcript,
      hook_event_name: event,
      prompt: 'selam'
    })
  writeFileSync(
    command,
    `#!/bin/bash
[ "$1" = --version ] && { echo '2.1.300 (Claude Code)'; exit 0; }
post() {
  curl -sS -m 5 -X POST "http://127.0.0.1:$ORCA_AGENT_HOOK_PORT/hook/claude" \\
    -H "X-Orca-Agent-Hook-Token: $ORCA_AGENT_HOOK_TOKEN" \\
    --data-urlencode "paneKey=$ORCA_PANE_KEY" --data-urlencode "tabId=$ORCA_TAB_ID" \\
    --data-urlencode "worktreeId=$ORCA_WORKTREE_ID" --data-urlencode "env=$ORCA_AGENT_HOOK_ENV" \\
    --data-urlencode "version=$ORCA_AGENT_HOOK_VERSION" \\
    --data-urlencode "launchToken=$ORCA_AGENT_LAUNCH_TOKEN" --data-urlencode "payload=$1" >/dev/null
}
post '${payload('SessionStart')}'
post '${payload('UserPromptSubmit')}'
while read -r _; do post '${payload('Stop')}'; done
`
  )
  chmodSync(command, 0o755)
  return command
}

const step = (cwd: string, command: string): string =>
  `${JSON.stringify({ type: 'assistant', cwd, message: { content: [{ type: 'tool_use', name: 'Bash', input: { command } }] } })}\n`

test('the Git panel shows the worktree of the agent in front', async ({ orcaPage }, testInfo) => {
  test.skip(!PLUGIN_DIR, 'the Git panel plugin is not installed on this Mac')
  test.setTimeout(300_000)
  await waitForSessionReady(orcaPage)
  const root = mkdtempSync(path.join(realTmp(), 'orca-git-agent-'))
  const repo = repository(root, 'project')
  const inside = path.join(repo, '.claude/worktrees/ticket')
  const outside = path.join(root, 'review')
  git(repo, 'worktree', 'add', '-q', '-b', 'fix/ticket', inside)
  git(repo, 'worktree', 'add', '-q', '-b', 'review/pr', outside)
  const talk = (name: string, text: string): string => {
    const file = path.join(root, `${name}.jsonl`)
    writeFileSync(file, text)
    return file
  }
  // One agent's shell stands in its worktree; the other's stays in the project and only names its worktree.
  const ticket = talk('ticket', step(inside, 'git status'))
  const review = talk('review', step(repo, `cd ${outside} && git diff`).repeat(3))
  await addRepo(orcaPage, repo)
  const listed = (target: string): boolean =>
    Object.values(window.__store!.getState().worktreesByRepo)
      .flat()
      .some((row) => row.path === target)
  await expect.poll(() => orcaPage.evaluate(listed, repo), { timeout: 60_000 }).toBe(true)
  const panel = await installPlugin(orcaPage, PLUGIN_DIR!)
  const open = (worktreePath: string, name: string, claude: string | null): Promise<string> =>
    orcaPage.evaluate(
      async ({ target, title, command, tab }) => {
        const store = window.__store!
        const worktree = Object.values(store.getState().worktreesByRepo)
          .flat()
          .find((row) => row.path === target)!
        store.getState().setActiveWorktree(worktree.id, 'local')
        store.getState().setRightSidebarTab(tab)
        store.getState().setRightSidebarOpen(true)
        if (command) {
          await store.getState().updateSettings({ agentCmdOverrides: { claude: command } })
        }
        const created = store
          .getState()
          .createTab(
            worktree.id,
            undefined,
            undefined,
            command
              ? { launchAgent: 'claude', pendingStartup: { command, launchAgent: 'claude' } }
              : undefined
          )
        store.getState().setTabCustomTitle(created.id, title)
        return created.id
      },
      { target: worktreePath, title: name, command: claude, tab: panel }
    )
  const pick = (name: string, page = orcaPage): Promise<void> =>
    page.locator(`[data-tab-strip-slot] [data-tab-title="${name}"]`).click()
  const showsSoon = (folder: string, page = orcaPage): Promise<void> =>
    expect.poll(() => shownRoot(page), { timeout: 60_000 }).toBe(folder)
  try {
    const id = (last: string): string => `7d6c1f0e-6a51-4d0a-9d0e-0c5b1a2f3e4${last}`
    await open(repo, 'Talep', fakeClaude(root, 'a', id('a'), ticket))
    await showsSoon(inside)
    await orcaPage.screenshot({ path: testInfo.outputPath('ticket.png') })
    await open(repo, 'Inceleme', fakeClaude(root, 'b', id('b'), review))
    await showsSoon(outside)
    await open(repo, 'Kabuk', null)
    await showsSoon(repo)
    await pick('Talep')
    await showsSoon(inside)

    // A worktree picked by hand stays while the same agent is in front, and goes with it.
    await inPanel(orcaPage, `window.Git.worktrees.show(${JSON.stringify(outside)}); null`)
    await showsSoon(outside)
    await inPanel(orcaPage, 'window.Git.orca.check(); null')
    await orcaPage.waitForTimeout(3000)
    expect(await shownRoot(orcaPage)).toBe(outside)
    await pick('Kabuk')
    await showsSoon(repo)

    // From a paired Mac the panel follows the agents that work here.
    await orcaPage.evaluate(() => {
      const off = { customFeatures: { enabled: { 'desktop-relay-pairing': false } } }
      return window.__store!.getState().updateSettings(off)
    })
    const offer = await createRuntimeDesktopPairingOffer(orcaPage)
    const client = await launchPairedElectronClient(offer, testInfo, 'git-agent')
    try {
      const { page } = client
      const tab = await installPlugin(page, PLUGIN_DIR!)
      await expect.poll(() => page.evaluate(listed, repo), { timeout: 60_000 }).toBe(true)
      await page.evaluate(
        ({ target, hostId, panelTab }) => {
          const state = window.__store!.getState()
          const row = Object.values(state.worktreesByRepo)
            .flat()
            .find((worktree) => worktree.path === target)!
          state.setActiveWorktree(row.id, hostId)
          state.setRightSidebarTab(panelTab)
          state.setRightSidebarOpen(true)
        },
        { target: repo, hostId: `runtime:${client.environmentId}` as const, panelTab: tab }
      )
      await pick('Talep', page)
      await showsSoon(inside, page)
      await page.screenshot({ path: testInfo.outputPath('paired-ticket.png') })
      await pick('Inceleme', page)
      await showsSoon(outside, page)
      await pick('Kabuk', page)
      await showsSoon(repo, page)
    } finally {
      await client.dispose()
    }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

/** Git and Orca name the resolved folder; macOS links /var to /private/var. */
function realTmp(): string {
  return execFileSync('/bin/pwd', ['-P'], { cwd: os.tmpdir(), encoding: 'utf8' }).trim()
}
