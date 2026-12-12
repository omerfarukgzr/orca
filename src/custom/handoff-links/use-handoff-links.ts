import { useSyncExternalStore } from 'react'
import type { HandoffLinks } from './handoff-links-types'

let links: HandoffLinks = {}
let started = false
const listeners = new Set<() => void>()

function publish(next: HandoffLinks): void {
  links = next
  for (const listener of listeners) {
    listener()
  }
}

function start(): void {
  const bridge = window.orcaHandoffLinks
  if (started || !bridge) {
    return
  }
  started = true
  void bridge.read().then(publish, () => undefined)
  bridge.onChange(publish)
}

function subscribe(listener: () => void): () => void {
  start()
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Child tab id → parent tab id, as orca-devret recorded them; follows the file live. */
export function useHandoffLinks(): HandoffLinks {
  return useSyncExternalStore(subscribe, () => links)
}
