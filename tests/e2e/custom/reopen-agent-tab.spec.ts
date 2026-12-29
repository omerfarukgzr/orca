// Fork: ⌘⇧T brings a closed agent tab back in its own conversation, also when the tab runs on a paired Mac.
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, type Page } from '@stablyai/playwright-test'
import { test } from '../desktop/electron-fixtures/orca-app'
import { waitForActiveWorktree, waitForSessionReady } from '../desktop/renderer-probes/store'
import { waitForActiveTerminalManager } from '../terminal/layout/terminal-pane-operations'
import {
  createRuntimeDesktopPairingOffer,
  launchPairedElectronClient
} from '../remote/paired-runtime/client-hosts/paired-electron-client'

const SESSION = '7d6c1f0e-6a51-4d0a-9d0e-0c5b1a2f3e4d'
const NAME = 'Konuşma'

/** Stands in for Claude Code: notes how it was started and reports one finished turn of its conversation. */
function fakeClaude(dir: string): { command: string; starts: () => string[] } {
  const command = path.join(dir, 'claude')
  const log = path.join(dir, 'starts.log')
  const post = (event: string): string =>
    `post '${JSON.stringify({ session_id: SESSION, hook_event_name: event, prompt: 'selam' })}'`
  writeFileSync(
    command,
    `#!/bin/bash
[ "$1" = --version ] && { echo '2.1.300 (Claude Code)'; exit 0; }
echo "start $*" >> '${log}'
post() {
  curl -sS -m 5 -X POST "http://127.0.0.1:$ORCA_AGENT_HOOK_PORT/hook/claude" \\
    -H "X-Orca-Agent-Hook-Token: $ORCA_AGENT_HOOK_TOKEN" \\
    --data-urlencode "paneKey=$ORCA_PANE_KEY" --data-urlencode "tabId=$ORCA_TAB_ID" \\
    --data-urlencode "worktreeId=$ORCA_WORKTREE_ID" --data-urlencode "env=$ORCA_AGENT_HOOK_ENV" \\
    --data-urlencode "version=$ORCA_AGENT_HOOK_VERSION" \\
    --data-urlencode "launchToken=$ORCA_AGENT_LAUNCH_TOKEN" --data-urlencode "payload=$1" >/dev/null
}
${post('SessionStart')}
${post('UserPromptSubmit')}
${post('Stop')}
while read -r _; do :; done
`
  )
  chmodSync(command, 0o755)
  return {
    command,
    starts: () => (existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : [])
  }
}

const names = (page: Page): Promise<string[]> =>
  page
    .locator('[data-tab-strip-slot] [data-tab-title]')
    .evaluateAll((tabs) => tabs.map((tab) => tab.getAttribute('data-tab-title') ?? ''))

/** Opens the agent on this window's worktree and waits until its conversation is known. */
async function openAgent(page: Page, command: string): Promise<string> {
  await waitForSessionReady(page)
  const worktreeId = await waitForActiveWorktree(page)
  await waitForActiveTerminalManager(page)
  await page.evaluate(
    async ({ id, claude, name }) => {
      const state = window.__store!.getState()
      await state.updateSettings({
        agentCmdOverrides: { claude },
        skipCloseTerminalWithRunningProcessConfirm: true,
        customFeatures: { enabled: { 'desktop-relay-pairing': false } }
      })
      const tab = window.__store!.getState().createTab(id, undefined, undefined, {
        launchAgent: 'claude',
        pendingStartup: { command: claude, launchAgent: 'claude' }
      })
      window.__store!.getState().setTabCustomTitle(tab.id, name)
    },
    { id: worktreeId, claude: command, name: NAME }
  )
  await expect
    .poll(
      () =>
        page.evaluate(
          (session) =>
            [...window.__store!.getState().agentStatusByPaneKey.values()].some(
              (row) => row.providerSession?.id === session && row.state === 'done'
            ),
          SESSION
        ),
      { timeout: 30_000 }
    )
    .toBe(true)
  return worktreeId
}

async function closeAndReopen(page: Page, starts: () => string[]): Promise<void> {
  const tab = page.locator(`[data-tab-strip-slot]:has([data-tab-title="${NAME}"])`)
  await tab.click()
  const count = (await names(page)).length
  await tab.click({ button: 'middle' })
  await expect.poll(() => names(page)).not.toContain(NAME)
  await page.keyboard.press('Meta+Shift+T')
  await expect.poll(starts, { timeout: 20_000 }).toHaveLength(2)
  expect(starts()[1]).toContain(`--resume ${SESSION}`)
  // Its name and its place alone, no plain shell beside it.
  await expect.poll(() => names(page), { timeout: 15_000 }).toContain(NAME)
  await page.waitForTimeout(1000)
  expect(await names(page)).toHaveLength(count)
}

let dir: string
test.beforeEach(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'orca-reopen-'))
})
test.afterEach(() => rmSync(dir, { recursive: true, force: true }))

test('a tab closed here resumes its conversation', async ({ orcaPage: page }) => {
  const claude = fakeClaude(dir)
  await openAgent(page, claude.command)
  await closeAndReopen(page, claude.starts)
})

test('a tab of a paired Mac closed from here resumes there', async ({
  orcaPage: host
}, testInfo) => {
  test.setTimeout(240_000)
  const claude = fakeClaude(dir)
  const worktreeId = await openAgent(host, claude.command)
  const offer = await createRuntimeDesktopPairingOffer(host)
  const client = await launchPairedElectronClient(offer, testInfo, 'reopen-agent-tab')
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
      async ({ id, on }) => {
        await window
          .__store!.getState()
          .updateSettings({ skipCloseTerminalWithRunningProcessConfirm: true })
        window.__store!.getState().setActiveWorktree(id, on)
      },
      { id: worktreeId, on: `runtime:${client.environmentId}` as const }
    )
    await expect.poll(() => names(page), { timeout: 60_000 }).toContain(NAME)
    await closeAndReopen(page, claude.starts)
    await expect.poll(() => names(host)).toContain(NAME)
    await page.screenshot({ path: testInfo.outputPath('paired-reopened.png') })
  } finally {
    await client.dispose()
  }
})
