import { EventEmitter } from 'node:events'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { beforeEach, expect, it, vi } from 'vitest'
import type * as LandedUrls from './landed-urls'

const at = vi.hoisted(() => ({ userData: '' }))
vi.mock('../../shared/app-lifecycle/app-environment', () => ({
  getAppEnvironment: () => ({ getPath: () => at.userData })
}))

const ASKED = 'http://a.test/question-answers/16243'
const LANDED = 'http://a.test/question-requests/16419'

let landed: typeof LandedUrls

class Guest extends EventEmitter {
  index = -1
  navigationHistory = { getActiveIndex: () => this.index, length: () => this.index + 1 }

  load(url: string, committed = url): void {
    this.index++
    this.emit('did-start-navigation', {}, url, false, true)
    this.emit('did-navigate', {}, committed)
  }
  route(url: string, how: 'push' | 'replace'): void {
    this.index += how === 'push' ? 1 : 0
    this.emit('did-navigate-in-page', {}, url, true)
  }
}

const watch = (pageId: () => string | undefined = () => 'p1'): Guest => {
  const guest = new Guest()
  landed.watchLandings(guest as unknown as Electron.WebContents, pageId)
  return guest
}

beforeEach(async () => {
  vi.useFakeTimers()
  at.userData = mkdtempSync(path.join(tmpdir(), 'landings-'))
  vi.resetModules()
  landed = await import('./landed-urls')
})

it('finds a page whose own script replaced the address after it loaded', () => {
  const guest = watch()
  guest.load(ASKED)
  expect(landed.landingsOf(ASKED)).toEqual({})
  vi.advanceTimersByTime(1500)
  guest.route(LANDED, 'replace')
  expect(landed.landingsOf(ASKED)).toEqual({ p1: LANDED })
  expect(landed.landingsOf(LANDED)).toEqual({})
})

it('follows a server redirect, and one the script adds to it', () => {
  const guest = watch()
  guest.load('http://a.test/s', ASKED)
  guest.route(LANDED, 'replace')
  expect(landed.landingsOf('http://a.test/s')).toEqual({ p1: LANDED })
  expect(landed.landingsOf(ASKED)).toEqual({ p1: LANDED })
})

it('a link followed, or an address replaced long after, is not a redirect', () => {
  const guest = watch()
  guest.load(ASKED)
  guest.route(LANDED, 'push')
  guest.load('http://a.test/new')
  vi.advanceTimersByTime(60_000)
  guest.route('http://a.test/saved/1', 'replace')
  expect(landed.landingsOf(ASKED)).toEqual({})
  expect(landed.landingsOf('http://a.test/new')).toEqual({})
})

it('files a page registered only after it landed', () => {
  let id: string | undefined
  const guest = watch(() => id)
  guest.load(ASKED)
  guest.route(LANDED, 'replace')
  expect(landed.landingsOf(ASKED)).toEqual({})
  id = 'p1'
  guest.emit('did-stop-loading')
  expect(landed.landingsOf(ASKED)).toEqual({ p1: LANDED })
})

it('knows it after a restart, where the page comes back at the landed address', async () => {
  const guest = watch()
  guest.load(ASKED)
  guest.route(LANDED, 'replace')
  vi.resetModules()
  landed = await import('./landed-urls')
  watch().load(LANDED)
  expect(landed.landingsOf(ASKED)).toEqual({ p1: LANDED })
})
