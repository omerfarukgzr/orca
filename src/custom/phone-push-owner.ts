// A Mac that shows another Mac's session pushes its alerts too, and a tap on that push opens the session
// through the wrong Mac. The Mac that runs the session answers for every phone it can push, sent or not:
// an alert it holds back because someone is at the desk must not arrive through the mirror instead.
import {
  livePushTargets,
  type PushDispatcherRegistry
} from '../main/runtime/push/push-target-registry'
import type {
  PushCoverageRequest,
  PushCoverageResult
} from '../shared/rpc-contract/notifications/notifications-params'
import { customLog } from './event-log/custom-log'
import { isCustomFeatureEnabled } from './features'

export function ownedPhonePushes(
  registry: Pick<PushDispatcherRegistry, 'listDevices'>,
  request: PushCoverageRequest
): PushCoverageResult | undefined {
  if (!isCustomFeatureEnabled('phone-push-owner')) {
    return undefined
  }
  const own = new Set(
    livePushTargets(registry.listDevices(), Date.now()).map(
      (target) => target.registration.tokenDigest
    )
  )
  // A phone paired only with the mirror is left out, so the mirror still pushes it.
  const coveredTokenDigests = request.tokenDigests.filter((digest) => own.has(digest))
  customLog('phone-push-owner', 'mirror asked', {
    phones: request.tokenDigests.length,
    kept: coveredTokenDigests.length
  })
  return { coveredTokenDigests }
}
