// What this Orca tells paired Orcas about its handoffs: each terminal row carries the tab that opened it.
// Electron-free, so runtime code and tests can load it.
import type { RuntimeMobileSessionTabsResult } from '../../shared/remote-runtime/session-graph/runtime-session-contracts'
import { isCustomFeatureEnabled } from '../features'
import type { HandoffLinks } from './handoff-links-types'

let links: HandoffLinks = {}

/** Takes the link file's content; returns the tabs whose opener changed. */
export function setHostHandoffLinks(next: HandoffLinks): Set<string> {
  const previous = links
  links = next
  return new Set(
    [...Object.keys(previous), ...Object.keys(next)].filter((id) => previous[id] !== next[id])
  )
}

/** Adds the opener to each handoff's rows; the same frame when it holds none. */
export function withHandoffOpeners(
  frame: RuntimeMobileSessionTabsResult
): RuntimeMobileSessionTabsResult {
  if (
    !isCustomFeatureEnabled('handoff-links') ||
    !frame.tabs.some((tab) => tab.type === 'terminal' && links[tab.parentTabId])
  ) {
    return frame
  }
  return {
    ...frame,
    tabs: frame.tabs.map((tab) => {
      const opener = tab.type === 'terminal' ? links[tab.parentTabId] : undefined
      return tab.type === 'terminal' && opener ? { ...tab, handoffOpenerTabId: opener } : tab
    })
  }
}
