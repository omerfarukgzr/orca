// Fork (remote-mic): what the user says into a paired Mac's Claude survives a link that stalls, drops or dies.
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import net from 'node:net'
import { join } from 'node:path'
import { expect, type Page } from '@stablyai/playwright-test'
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

/** Claude's prompt box with `/voice tap`: space records, space sends, Esc drops. Keys go to a file. */
const CLAUDE = `
const fs = require('fs')
let recording = false
const draw = () => {
  const rule = '─'.repeat(40)
  const rows = ['', recording ? '      ⏺ REC · tap to send' : '', rule, '❯ ', rule, '  bypass permissions']
  process.stdout.write('\\x1b[2J\\x1b[H' + rows.join('\\r\\n') + '\\x1b[4;3H')
}
process.stdin.setRawMode(true)
process.stdin.on('data', (data) => {
  const key = String(data)
  if (key !== ' ' && key !== '\\x1b') return
  const did = key === ' ' ? (recording ? 'sent' : 'started') : recording ? 'dropped' : 'esc'
  recording = did === 'started'
  fs.appendFileSync(process.argv[2], did + '\\n')
  draw()
})
process.stdout.on('resize', draw)
draw()
`

/** Stands in for the native helper: takes audio, plays it in real time, and counts it in a file. */
const HELPER = `#!${process.execPath}
const fs = require('fs')
let bytes = 0
let end = Date.now()
process.stdout.write('ready\\n')
process.stdin.on('data', (data) => {
  bytes += data.length
  const total = bytes / 2
  end = Math.max(end, Date.now()) + data.length / 32
  setTimeout(() => process.stdout.write('played ' + total + '\\n'), end - Date.now())
  fs.writeFileSync(process.env.REMOTE_MIC_HEARD, String(bytes / 32))
})
process.stdin.on('end', () => process.exit(0))
`

const work = join(process.cwd(), 'test-results', `remote-mic-link-${process.pid}`)
const helper = join(work, 'helper.cjs')
const heardFile = join(work, 'heard')

test.use({ orcaAppExtraEnv: { ORCA_E2E_REMOTE_MIC_HELPER: helper, REMOTE_MIC_HEARD: heardFile } })
test.beforeAll(() => {
  mkdirSync(work, { recursive: true })
  writeFileSync(helper, HELPER)
  chmodSync(helper, 0o755)
})
test.afterAll(() => rmSync(work, { recursive: true, force: true }))

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

type Link = 'up' | 'answers-late' | 'stalled' | 'down'

/** The road between the two Macs. A held byte arrives when the link is up again, as TCP would have it. */
async function road(target: URL) {
  const sockets = new Set<net.Socket>()
  const held: (() => void)[] = []
  let link: Link = 'up'
  const server = net.createServer((near) => {
    if (link === 'down') {
      near.destroy()
      return
    }
    const far = net.connect(Number(target.port), target.hostname)
    for (const [from, to] of [
      [near, far],
      [far, near]
    ] as const) {
      sockets.add(from)
      from.on('data', (chunk) => {
        const pass = (): void => void (to.writable && to.write(chunk))
        const holds = link === 'stalled' || (link === 'answers-late' && from === far)
        if (holds) {
          held.push(pass)
        } else {
          pass()
        }
      })
      from.on('close', () => to.destroy())
      from.on('error', () => to.destroy())
    }
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const url = new URL(target)
  const address = server.address()
  if (!address || typeof address === 'string') {
    throw new Error('The road has no port')
  }
  url.port = String(address.port)
  const set = (next: Link): void => {
    link = next
    if (next === 'down') {
      held.length = 0
      sockets.forEach((socket) => socket.destroy())
      sockets.clear()
    } else if (next === 'up') {
      held.splice(0).forEach((pass) => pass())
    }
  }
  return {
    url: url.toString().replace(/\/$/, ''),
    set,
    close: () => {
      set('down')
      server.close()
    }
  }
}

async function readTerminal(page: Page, tabId: string): Promise<string> {
  return page.evaluate((id) => {
    const terminal = window.__paneManagers?.get(id)?.getPanes?.()[0]?.terminal
    const buffer = terminal?.buffer.active
    const rows = Array.from(
      { length: terminal?.rows ?? 0 },
      (_, row) => buffer?.getLine(buffer.viewportY + row)?.translateToString(true) ?? ''
    )
    return rows.join('\n')
  }, tabId)
}

test('a stalled, dropped or dead link does not lose what was said', async ({
  electronApp,
  orcaPage,
  testRepoPath
}, testInfo) => {
  test.setTimeout(240_000)
  await waitForActivePanePtyId(orcaPage, 60_000)
  const { home, userData } = await electronApp.evaluate(({ app }) => ({
    home: app.getPath('home'),
    userData: app.getPath('userData')
  }))
  mkdirSync(join(home, '.claude'), { recursive: true })
  writeFileSync(
    join(home, '.claude/settings.json'),
    JSON.stringify({ voice: { enabled: true, mode: 'tap' } })
  )
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the fork's switches are real settings that Orca's own type does not list.
  const settings = { customFeatures: { enabled: { 'desktop-relay-pairing': false } } } as never
  await orcaPage.evaluate((next) => window.__store!.getState().updateSettings(next), settings)

  const script = join(testRepoPath, '.claude-voice.cjs')
  const didFile = join(work, 'did')
  writeFileSync(script, CLAUDE)
  writeFileSync(didFile, '')
  const did = (): string[] => readFileSync(didFile, 'utf8').split('\n').filter(Boolean)
  const heardMs = (): number =>
    existsSync(heardFile) ? Number(readFileSync(heardFile, 'utf8')) : 0

  const worktreeId = await orcaPage.evaluate(() => window.__store!.getState().activeWorktreeId!)
  const host = new RuntimeClient(userData, 15_000)
  const { result } = await host.call<{ terminal: { handle: string } }>('terminal.create', {
    worktree: `id:${worktreeId}`,
    title: 'claude',
    command: `'${process.execPath}' '${script}' '${didFile}'`
  })
  await host.call('terminal.focus', { terminal: result.terminal.handle })

  const direct = parsePairingCode((await createRuntimeDesktopPairingOffer(orcaPage)).pairingUrl)!
  const hop = await road(new URL(direct.endpoint))
  const client = await launchPairedElectronClient(
    { pairingUrl: encodePairingOffer({ ...direct, endpoint: hop.url }) },
    testInfo,
    'remote-mic'
  )
  const { page } = client
  try {
    await page.evaluate(() => {
      navigator.mediaDevices.getUserMedia = async () => {
        const context = new AudioContext()
        const tone = context.createOscillator()
        const out = context.createMediaStreamDestination()
        tone.connect(out)
        tone.start()
        return out.stream
      }
    })
    const isKnown = (): Promise<boolean> =>
      page.evaluate(
        (id) =>
          window
            .__store!.getState()
            .allWorktrees()
            .some((worktree) => worktree.id === id),
        worktreeId
      )
    await expect.poll(isKnown, { timeout: 60_000 }).toBe(true)
    await page.evaluate(
      ({ worktreeId, environmentId }) => {
        const state = window.__store!.getState()
        state.setActiveView('terminal')
        state.setActiveWorktree(worktreeId, `runtime:${environmentId}`)
      },
      { worktreeId, environmentId: client.environmentId }
    )
    let tabId = ''
    const findTab = async (): Promise<string> => {
      tabId = await page.evaluate((handle) => {
        const layouts = Object.entries(window.__store!.getState().terminalLayoutsByTabId)
        const found = layouts.find(([, layout]) =>
          Object.values(layout?.ptyIdsByLeafId ?? {}).some((id) => id.includes(handle))
        )
        return found?.[0] ?? ''
      }, result.terminal.handle)
      return tabId
    }
    await expect.poll(findTab, { timeout: 60_000 }).not.toBe('')
    await page.evaluate((id) => window.__store!.getState().setActiveTab(id), tabId)
    const screen = (): Promise<string> => readTerminal(page, tabId)
    const press = (key: string): Promise<void> =>
      page.evaluate(
        ({ id, key }) => {
          const { terminal } = window.__paneManagers!.get(id)!.getPanes()[0]!
          terminal.focus()
          terminal.input(key, true)
        },
        { id: tabId, key }
      )
    const toast = page.getByText('Karşı Mac’le bağlantı koptu')

    /** Speaks 1.5 s, lets the link misbehave, and gives back how long the user has been talking. */
    const speak = async (link: Link, ms: number): Promise<() => number> => {
      writeFileSync(didFile, '')
      rmSync(heardFile, { force: true })
      await expect.poll(screen, { timeout: 30_000 }).toMatch(/❯/)
      await pause(1_200)
      const startedAt = Date.now()
      await press(' ')
      await expect.poll(did, { timeout: 10_000 }).toEqual(['started'])
      await expect.poll(heardMs, { timeout: 10_000 }).toBeGreaterThan(1_500)
      hop.set(link)
      await pause(ms)
      return () => Date.now() - startedAt
    }

    for (const link of ['answers-late', 'stalled', 'down'] as const) {
      await test.step(`${link} for 6 s, then the user goes on and sends`, async () => {
        const spokenMs = await speak(link, 6_000)
        expect(did()).toEqual(['started'])
        hop.set('up')
        await pause(2_000)
        const saidMs = spokenMs()
        await press(' ')
        await expect.poll(did, { timeout: 30_000 }).toEqual(['started', 'sent'])
        expect(heardMs()).toBeGreaterThan(saidMs - 1_000)
        await expect(toast).toHaveCount(0)
      })
    }

    await test.step('Esc in a stall still drops the words', async () => {
      await speak('stalled', 1_000)
      await press('\x1b')
      await pause(4_000)
      hop.set('up')
      await expect.poll(did, { timeout: 20_000 }).toEqual(['started', 'dropped'])
    })

    await test.step('a dead link sends what had arrived', async () => {
      await speak('stalled', 12_000)
      expect(did()).toEqual(['started'])
      await expect.poll(did, { timeout: 10_000 }).toEqual(['started', 'sent'])
      expect(heardMs()).toBeGreaterThan(1_500)
      await expect(toast).toBeVisible({ timeout: 10_000 })
    })
  } finally {
    hop.set('up')
    await client.dispose()
    hop.close()
  }
})
