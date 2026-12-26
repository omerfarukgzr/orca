import { afterEach, expect, it } from 'vitest'
import { PushDispatcher } from '../main/runtime/push/push-dispatcher'
import type { PushSendNotification } from '../main/runtime/push/push-gateway-client'
import type { MobileNotificationDispatchEvent } from '../main/runtime/push/notifications/runtime-mobile-notification-controller'
import { setCustomSettingsSource } from './features'

afterEach(() => setCustomSettingsSource(null))

function mac(phones: string[], owner?: PushDispatcher) {
  const sent: PushSendNotification[] = []
  const devices = phones.map((phone) => ({
    deviceId: phone,
    pushRegistration: {
      registrationId: `reg-${phone}`,
      tokenDigest: phone,
      filter: { onlyWhenDesktopAway: true },
      expiresAt: Date.now() + 60_000
    }
  }))
  const dispatcher = new PushDispatcher({
    client: {
      send: async ({ registrationIds, notification }) => {
        sent.push(notification)
        return {
          ok: true,
          results: registrationIds.map((registrationId) => ({ registrationId, status: 'queued' }))
        }
      }
    },
    registry: { listDevices: () => devices, setPushRegistration: () => true },
    ...(owner
      ? {
          coverage: {
            ask: async (_host, request) => ({
              digests: new Set((await owner.coveredTokenDigests(request)).coveredTokenDigests),
              receipts: new Map()
            })
          }
        }
      : {})
  })
  dispatcher.start()
  return { dispatcher, sent }
}

function finish(over: Partial<MobileNotificationDispatchEvent>): MobileNotificationDispatchEvent {
  return {
    type: 'notification',
    source: 'agent-task-complete',
    agentState: 'done',
    title: 'demo',
    body: 'done',
    worktreeId: 'repo::/work',
    paneKey: 'tab:leaf',
    emittedAt: Date.now(),
    notificationSeq: 1,
    notificationEpoch: 'epoch',
    desktopAway: true,
    ...over
  }
}

const mirrored = (): MobileNotificationDispatchEvent => finish({ executionHost: 'runtime:owner' })
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 20))

it('leaves the phone to the owner when the mirror is faster', async () => {
  const owner = mac(['iphone'])
  const mirror = mac(['iphone'], owner.dispatcher)
  mirror.dispatcher.enqueue(mirrored())
  await settle()
  owner.dispatcher.enqueue(finish({}))
  await settle()
  expect(owner.sent).toHaveLength(1)
  expect(mirror.sent).toHaveLength(0)
})

it('does not push through the mirror what the owner held back for someone at its desk', async () => {
  const owner = mac(['iphone'])
  const mirror = mac(['iphone'], owner.dispatcher)
  owner.dispatcher.enqueue(finish({ desktopAway: false }))
  mirror.dispatcher.enqueue(mirrored())
  await settle()
  expect([...owner.sent, ...mirror.sent]).toHaveLength(0)
})

it('still pushes a phone paired only with the mirror', async () => {
  const mirror = mac(['ipad'], mac(['iphone']).dispatcher)
  mirror.dispatcher.enqueue(mirrored())
  await settle()
  expect(mirror.sent).toHaveLength(1)
})

it('keeps the stock behaviour when switched off', async () => {
  setCustomSettingsSource(() => ({ customFeatures: { enabled: { 'phone-push-owner': false } } }))
  const mirror = mac(['iphone'], mac(['iphone']).dispatcher)
  mirror.dispatcher.enqueue(mirrored())
  await settle()
  expect(mirror.sent).toHaveLength(1)
})
