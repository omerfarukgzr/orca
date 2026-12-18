import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  getAppEnvironment,
  hasAppEnvironment,
  setAppEnvironment,
  type AppEnvironment
} from '../shared/app-lifecycle/app-environment'
import type { PairedRuntimeConnection } from '../shared/remote-runtime/pairing/paired-runtime-connection'
import {
  runtimeRelayEndpoint,
  runtimeRelayPairingTestSwitchOn
} from '../shared/remote-runtime/pairing/runtime-relay-endpoint'
import { remoteRuntimeOneLinkAllowed } from '../main/ipc/runtime-environments/connections/runtime-environment-one-link'
import { CUSTOM_FEATURES_SETTING, setCustomSettingsSource } from './features'

const credential = { kind: 'token' as const, deviceToken: 'token' }
const direct: PairedRuntimeConnection = {
  endpoint: 'ws://127.0.0.1:6768',
  hostPublicKeyB64: 'key',
  credential
}
const relay: PairedRuntimeConnection = {
  ...direct,
  endpoint: runtimeRelayEndpoint({
    v: 1,
    directorUrl: 'https://relay.test',
    cellUrl: 'https://cell.test',
    assignmentEpoch: 1,
    relayHostId: 'H'.repeat(16),
    e2eeFraming: 2,
    inviteToken: 'I'.repeat(43),
    inviteExpiresAt: 4_102_444_800_000
  })
}

let previous: AppEnvironment | null = null

beforeEach(() => {
  previous = hasAppEnvironment() ? getAppEnvironment() : null
  // A shipped build: upstream's env test switches are ignored here.
  setAppEnvironment({ ...previous, isPackaged: () => true } as AppEnvironment)
  vi.stubEnv('ORCA_TEST_RUNTIME_RELAY_PAIRING', '1')
  vi.stubEnv('ORCA_TEST_REMOTE_RUNTIME_ONE_LINK', '1')
  vi.stubEnv('ORCA_DISABLE_REMOTE_RUNTIME_ONE_LINK', '')
})

afterEach(() => {
  vi.unstubAllEnvs()
  setCustomSettingsSource(() => undefined)
  if (previous) {
    setAppEnvironment(previous)
  }
})

function switchTo(on: boolean | undefined): void {
  setCustomSettingsSource(() =>
    on === undefined
      ? {}
      : { [CUSTOM_FEATURES_SETTING]: { enabled: { 'desktop-relay-pairing': on } } }
  )
}

it('is on by default in a shipped build and the Kişisel switch turns it off', () => {
  switchTo(undefined)
  expect(runtimeRelayPairingTestSwitchOn()).toBe(true)
  switchTo(false)
  expect(runtimeRelayPairingTestSwitchOn()).toBe(false)
  expect(remoteRuntimeOneLinkAllowed('env-relay', relay)).toBe(false)
})

it('opens Relay pairing and the Relay host link, never one link for a direct host', () => {
  switchTo(true)
  expect(runtimeRelayPairingTestSwitchOn()).toBe(true)
  expect(remoteRuntimeOneLinkAllowed('env-relay', relay)).toBe(true)
  expect(remoteRuntimeOneLinkAllowed('env-direct', direct)).toBe(false)
})

it('follows "Hepsini kapat" and support’s local one-link kill', () => {
  setCustomSettingsSource(() => ({
    [CUSTOM_FEATURES_SETTING]: { allOff: true, enabled: { 'desktop-relay-pairing': true } }
  }))
  expect(runtimeRelayPairingTestSwitchOn()).toBe(false)

  switchTo(true)
  vi.stubEnv('ORCA_DISABLE_REMOTE_RUNTIME_ONE_LINK', '1')
  expect(remoteRuntimeOneLinkAllowed('env-relay', relay)).toBe(false)
})
