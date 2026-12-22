/**
 * A desktop paired over Relay carries all of a host's terminals on one stream. It watches a
 * full-screen TUI while the host's CLI focuses, closes and creates terminals in the same worktree and
 * the client's window is hidden and shown; the watched pane must keep following the program.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import net, { type AddressInfo } from 'node:net'
import path from 'node:path'
import { expect, type ElectronApplication, type Page } from '@stablyai/playwright-test'
import { test } from '../desktop/electron-fixtures/orca-app'
import {
  encodePairingOffer,
  parsePairingCode
} from '../../../src/shared/remote-runtime/pairing/pairing'
import { RuntimeClient } from '../../../src/cli/runtime/client'
import { waitForActivePanePtyId } from '../terminal/input/terminal'
import {
  createRuntimeDesktopPairingOffer,
  launchPairedElectronClient
} from '../remote/paired-runtime/client-hosts/paired-electron-client'

const TUI = `
const fs = require('fs')
let n = 0
const out = (s) => process.stdout.write(s)
out('\\x1b[?1049h\\x1b[?25l\\x1b[?1004h')
const frame = (full) => {
  n += 1
  const cols = process.stdout.columns || 80
  const rows = process.stdout.rows || 24
  let s = '\\x1b[?2026h' + (full ? '\\x1b[2J' : '')
  for (let r = 1; r < rows; r += 1) {
    if (full || r % 4 === n % 4) s += '\\x1b[' + r + ';1H\\x1b[3' + (r % 8) + 'm' + ('row' + r + ' ' + n + ' ').repeat(40).slice(0, cols - 1) + '\\x1b[0m'
  }
  s += '\\x1b[' + rows + ';1H\\x1b[2KTICK=' + n + ' ' + cols + 'x' + rows + '\\x1b[?2026l'
  out(s)
  fs.writeFileSync(process.argv[2], String(n))
}
process.stdout.on('resize', () => frame(true))
process.stdin.setRawMode && process.stdin.setRawMode(true)
process.stdin.on('data', (d) => { if (String(d) === 'q') process.exit(0) })
frame(true)
setInterval(() => frame(n % 20 === 0), 80)
`

const SECONDS = Number(process.env.FREEZE_SECONDS ?? 20)

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

const LATENCY_MS = Number(process.env.FREEZE_LATENCY_MS ?? 70)

/** A TCP hop that delays both directions in order, standing in for the Relay's round trip. */
async function delayedHop(target: URL): Promise<{ url: string; close: () => void }> {
  const sockets = new Set<net.Socket>()
  const server = net.createServer((near) => {
    const far = net.connect(Number(target.port), target.hostname)
    for (const [from, to] of [
      [near, far],
      [far, near]
    ] as const) {
      sockets.add(from)
      from.on('data', (chunk) => setTimeout(() => to.writable && to.write(chunk), LATENCY_MS))
      from.on('close', () => setTimeout(() => to.destroy(), LATENCY_MS))
      from.on('error', () => to.destroy())
    }
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  const hop = new URL(target)
  hop.port = String(port)
  return {
    url: hop.toString().replace(/\/$/, ''),
    close: () => {
      for (const socket of sockets) {
        socket.destroy()
      }
      server.close()
    }
  }
}

/** What ⌘H does to the client: the native event first, then Chromium's own visibility. */
async function hideOrShow(app: ElectronApplication, page: Page, shown: boolean): Promise<void> {
  await setWindowShown(app, shown)
  await page.evaluate((visible) => {
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => (visible ? 'visible' : 'hidden')
    })
    document.dispatchEvent(new Event('visibilitychange'))
    window.dispatchEvent(new Event(visible ? 'focus' : 'blur'))
  }, shown)
}

async function setWindowShown(app: ElectronApplication, shown: boolean): Promise<void> {
  await app.evaluate(({ BrowserWindow }, value) => {
    for (const window of BrowserWindow.getAllWindows()) {
      window.webContents.send('window:shown-changed', value)
    }
  }, shown)
}

type PaneView = {
  tick: number
  grid: string
  opacity: string
  retainedFrames: number
  paused: boolean | null
  sync: boolean | null
}

async function readPane(page: Page, tabId: string): Promise<PaneView> {
  return page.evaluate((id) => {
    const pane = window.__paneManagers?.get(id)?.getPanes?.()[0]
    if (!pane) {
      return { tick: -1, grid: 'no-pane', opacity: '', retainedFrames: 0, paused: null, sync: null }
    }
    const buffer = pane.terminal.buffer.active
    let tick = -1
    for (let row = 0; row < pane.terminal.rows; row += 1) {
      const line = buffer.getLine(buffer.viewportY + row)?.translateToString(true) ?? ''
      const match = /TICK=(\d+)/.exec(line)
      if (match) {
        tick = Number(match[1])
      }
    }
    const screen = pane.container.querySelector<HTMLElement>('.xterm-screen')
    const core = (
      pane.terminal as unknown as {
        _core?: {
          _renderService?: { _isPaused?: boolean }
          coreService?: { decPrivateModes?: { synchronizedOutput?: boolean } }
        }
      }
    )._core
    return {
      tick,
      grid: `${pane.terminal.cols}x${pane.terminal.rows}`,
      opacity: screen?.style.opacity ?? 'none',
      retainedFrames: pane.container.querySelectorAll('[data-terminal-replay-frame]').length,
      paused: core?._renderService?._isPaused ?? null,
      sync: core?.coreService?.decPrivateModes?.synchronizedOutput ?? null
    }
  }, tabId)
}

test('a paired pane keeps following its program while host terminals change around it', async ({
  electronApp,
  orcaPage,
  testRepoPath
}, testInfo) => {
  test.setTimeout(400_000)
  await waitForActivePanePtyId(orcaPage, 60_000)
  const worktreeId = await orcaPage.evaluate(() => window.__store!.getState().activeWorktreeId!)
  const userData = await electronApp.evaluate(({ app }) => app.getPath('userData'))
  const host = new RuntimeClient(userData, 15_000)
  const script = path.join(testRepoPath, '.freeze-tui.cjs')
  const tickFile = path.join(testRepoPath, '.freeze-tick')
  writeFileSync(script, TUI)
  const create = async (title: string, command?: string): Promise<string> => {
    const created = await host.call<{ terminal: { handle: string } }>('terminal.create', {
      worktree: `id:${worktreeId}`,
      title,
      ...(command ? { command } : {})
    })
    return created.result.terminal.handle
  }
  const watched = await create('watched', `node '${script}' '${tickFile}'`)
  await host.call('terminal.focus', { terminal: watched })
  const hostTick = (): number => Number(readFileSync(tickFile, 'utf8') || '0')

  // The isolated host has no Relay account, so it pairs over loopback.
  await orcaPage.evaluate(() =>
    window.__store!.getState().updateSettings({
      customFeatures: { enabled: { 'desktop-relay-pairing': false } }
    } as never)
  )
  const direct = parsePairingCode((await createRuntimeDesktopPairingOffer(orcaPage)).pairingUrl)!
  const hop = await delayedHop(new URL(direct.endpoint))
  const client = await launchPairedElectronClient(
    { pairingUrl: encodePairingOffer({ ...direct, endpoint: hop.url }) },
    testInfo,
    'freeze-watch',
    // A Relay pairing carries every stream on one link; this gives the loopback pairing the same.
    { extraEnv: { ORCA_TEST_REMOTE_RUNTIME_ONE_LINK: '1' } }
  )
  const log: string[] = []
  const note = (text: string): void => {
    log.push(`${new Date().toISOString().slice(11, 23)} ${text}`)
  }
  try {
    await client.app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0]?.setContentSize(1180, 720)
    )
    await expect
      .poll(
        () =>
          client.page.evaluate(
            (id) =>
              window.__store
                ?.getState()
                .allWorktrees()
                .some((w) => w.id === id) ?? false,
            worktreeId
          ),
        { timeout: 60_000 }
      )
      .toBe(true)
    await client.page.evaluate(
      ({ worktreeId, environmentId }) => {
        const state = window.__store!.getState()
        state.setActiveView('terminal')
        state.setActiveWorktree(worktreeId, `runtime:${environmentId}`)
      },
      { worktreeId, environmentId: client.environmentId }
    )
    const clientTab = async (handle: string): Promise<string | null> =>
      client.page.evaluate((wanted) => {
        const state = window.__store!.getState()
        for (const [tabId, layout] of Object.entries(state.terminalLayoutsByTabId)) {
          if (Object.values(layout?.ptyIdsByLeafId ?? {}).some((id) => id.includes(wanted))) {
            return tabId
          }
        }
        return null
      }, handle)
    let tabId = ''
    await expect
      .poll(async () => (tabId = (await clientTab(watched)) ?? ''), { timeout: 60_000 })
      .not.toBe('')
    const show = (id: string): Promise<void> =>
      client.page.evaluate((tab) => window.__store!.getState().setActiveTab(tab), id)
    await show(tabId)
    await expect
      .poll(async () => (await readPane(client.page, tabId)).tick, { timeout: 60_000 })
      .toBeGreaterThan(0)
    note(`watching ${JSON.stringify(await readPane(client.page, tabId))}`)

    const expectFollowing = async (step: string): Promise<void> => {
      const before = hostTick()
      let view = await readPane(client.page, tabId)
      const deadline = Date.now() + 6_000
      while (Date.now() < deadline && (view.tick < before || view.retainedFrames > 0)) {
        await pause(100)
        view = await readPane(client.page, tabId)
      }
      // Pixels, not the buffer: the freeze was seen on screen.
      const pixels = async (): Promise<string> =>
        createHash('sha1')
          .update(await client.page.screenshot({ clip: pictureOf }))
          .digest('hex')
      const pictureOf = await client.page.evaluate((id) => {
        const box = window.__paneManagers!.get(id)!.getPanes()[0]!.container.getBoundingClientRect()
        return { x: box.x, y: box.y, width: box.width, height: box.height }
      }, tabId)
      const first = await pixels()
      let painted = false
      for (let attempt = 0; attempt < 12 && !painted; attempt += 1) {
        await pause(150)
        painted = (await pixels()) !== first
      }
      note(`${step}: host>=${before} painted=${painted} ${JSON.stringify(view)}`)
      if (view.tick < before || view.retainedFrames > 0 || !painted) {
        throw new Error(`pane froze after ${step}\n${log.join('\n')}`)
      }
    }

    await expectFollowing('start')
    const endAt = Date.now() + SECONDS * 1000
    let round = 0
    while (Date.now() < endAt) {
      round += 1
      const other = await create(`other-${round}`)
      await host.call('terminal.focus', { terminal: other })
      await expectFollowing(`r${round} host focused other`)
      await hideOrShow(client.app, client.page, false)
      await pause([40, 900, 250, 110][round % 4]!)
      await hideOrShow(client.app, client.page, true)
      await pause([0, 60, 160, 330][Math.floor(round / 2) % 4]!)
      if (round % 2 === 0) {
        await expectFollowing(`r${round} window shown`)
      }
      await host.call('terminal.close', { terminal: other })
      const next = await create(`next-${round}`, 'printf hello')
      await expectFollowing(`r${round} host closed other and created next`)
      const nextTab = await clientTab(next)
      if (nextTab) {
        await show(nextTab)
        await pause(round % 2 === 0 ? 300 : 20)
        await show(tabId)
        await expectFollowing(`r${round} client switched away and back`)
      }
      await host.call('terminal.close', { terminal: next })
      await expectFollowing(`r${round} host closed next`)
    }
  } finally {
    await client.dispose()
    hop.close()
  }
})
