import { useSyncExternalStore } from 'react'
import { useAppStore } from '@/store/index'
import { isCustomFeatureEnabled } from '../features'
import type { HandoffLinks } from './handoff-links-types'
import { NO_LINKS, readHandoffLinks, subscribeHandoffLinks } from './handoff-links-live'

export { getHandoffLinks, writeHandoffLinks } from './handoff-links-live'

/** Child tab id → parent tab id, as orca-devret recorded them; follows the file live. */
export function useHandoffLinks(): HandoffLinks {
  const enabled = useAppStore((s) => isCustomFeatureEnabled('handoff-links', s.settings))
  const live = useSyncExternalStore(subscribeHandoffLinks, readHandoffLinks)
  return enabled ? live : NO_LINKS
}
