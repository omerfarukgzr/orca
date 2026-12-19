import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { CUSTOM_FEATURES_SETTING, setCustomSettingsSource } from '../features'
import {
  keepRelayResume,
  keptRelayResume,
  pruneRelayResume,
  setRelayResumeUserDataPath
} from './relay-resume-store'

const token = 'device-token-secret'
const entry = {
  resume: {
    token: 'resume-token',
    hash: 'h',
    version: 3,
    relay: { cellUrl: 'https://cell.test', relayHostId: 'H'.repeat(16) }
  }
}

let dir = ''

function featureOn(on: boolean): void {
  setCustomSettingsSource(() => ({
    [CUSTOM_FEATURES_SETTING]: { enabled: { 'desktop-relay-pairing': on } }
  }))
}

/** A new app run: the same user data, nothing in memory. */
function restart(): void {
  setRelayResumeUserDataPath(() => dir)
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'relay-resume-'))
  featureOn(true)
  restart()
})

afterEach(() => {
  setRelayResumeUserDataPath(null)
  setCustomSettingsSource(null)
  rmSync(dir, { recursive: true, force: true })
})

it('keeps the resume credential across a restart, in an owner-only file without the device token', () => {
  keepRelayResume(token, entry)
  restart()
  expect(keptRelayResume(token)).toEqual(entry)

  const path = join(dir, 'custom-relay-resume.json')
  expect(statSync(path).mode & 0o077).toBe(0)
  expect(readFileSync(path, 'utf8')).not.toContain(token)
})

it('keeps and reads nothing while the switch is off', () => {
  featureOn(false)
  keepRelayResume(token, entry)
  featureOn(true)
  restart()
  expect(keptRelayResume(token)).toBeUndefined()
})

it('drops a removed or re-paired server, but never everything on an empty list', () => {
  keepRelayResume(token, entry)
  keepRelayResume('other-token', entry)
  pruneRelayResume([])
  expect(keptRelayResume(token)).toEqual(entry)

  pruneRelayResume(['other-token'])
  restart()
  expect(keptRelayResume(token)).toBeUndefined()
  expect(keptRelayResume('other-token')).toEqual(entry)
})
