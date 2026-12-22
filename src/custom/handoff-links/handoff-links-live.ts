// The handoff links as the renderer last read them. Store-free, so store slices (⌘⇧T reopen) can use it too.
import { isCustomFeatureEnabled } from '../features'
import { publishedHandoffs, subscribePublishedMenus } from '../host-menu/published-menus'
import type { HandoffLinks } from './handoff-links-types'

export const NO_LINKS: HandoffLinks = {}

/** This machine's link file. */
let local: HandoffLinks = {}
/** The file's links and the ones paired Orcas publish for their own tabs. */
let links: HandoffLinks = {}
let started = false
const listeners = new Set<() => void>()

function publish(next: HandoffLinks): void {
  local = next
  merge()
}

function merge(): void {
  links = { ...local, ...publishedHandoffs() }
  for (const listener of listeners) {
    listener()
  }
}

subscribePublishedMenus(merge)

function start(): void {
  const bridge = typeof window === 'undefined' ? undefined : window.orcaHandoffLinks
  if (started || !bridge) {
    return
  }
  started = true
  void bridge.read().then(publish, () => undefined)
  bridge.onChange(publish)
}

export function subscribeHandoffLinks(listener: () => void): () => void {
  start()
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function readHandoffLinks(): HandoffLinks {
  return links
}

/** The links as last read, for non-React callers (tab close and reopen). Empty while the feature is off. */
export function getHandoffLinks(): HandoffLinks {
  start()
  return isCustomFeatureEnabled('handoff-links') ? links : NO_LINKS
}

/** Records links and shows them at once; the file watch confirms them a moment later. */
export function writeHandoffLinks(next: HandoffLinks): void {
  if (Object.keys(next).length === 0) {
    return
  }
  publish({ ...local, ...next })
  void window.orcaHandoffLinks?.write(next).catch(() => undefined)
}
