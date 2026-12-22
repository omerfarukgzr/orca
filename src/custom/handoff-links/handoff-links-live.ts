// The handoff links as the renderer last read them. Store-free, so store slices (⌘⇧T reopen) can use it too.
import { isCustomFeatureEnabled } from '../features'
import type { RuntimeMobileSessionTabsResult } from '../../shared/remote-runtime/session-graph/runtime-session-contracts'
import { toWebTerminalSurfaceTabId } from '../../shared/workspace-layout/terminal-surface-id'
import type { HandoffLinks } from './handoff-links-types'

export const NO_LINKS: HandoffLinks = {}

/** This machine's link file. */
let local: HandoffLinks = {}
/** environment → workspace → links a paired Orca published, in this window's ids for its tabs. */
const hosts = new Map<string, Map<string, HandoffLinks>>()
let links: HandoffLinks = {}
let started = false
const listeners = new Set<() => void>()

function publish(next: HandoffLinks): void {
  local = next
  merge()
}

function merge(): void {
  links = Object.assign({}, local, ...[...hosts.values()].flatMap((byTree) => [...byTree.values()]))
  for (const listener of listeners) {
    listener()
  }
}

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

/** Keeps the openers a paired Orca published for one workspace; its last word stays through a disconnect. */
export function recordHostHandoffs(
  environmentId: string,
  worktreeId: string,
  tabs: RuntimeMobileSessionTabsResult['tabs']
): void {
  const next: HandoffLinks = {}
  for (const tab of tabs) {
    if (tab.type === 'terminal' && tab.handoffOpenerTabId) {
      next[toWebTerminalSurfaceTabId(tab.parentTabId)] = toWebTerminalSurfaceTabId(
        tab.handoffOpenerTabId
      )
    }
  }
  const byTree = hosts.get(environmentId) ?? new Map<string, HandoffLinks>()
  hosts.set(environmentId, byTree)
  const previous = byTree.get(worktreeId) ?? NO_LINKS
  const ids = Object.keys(next)
  if (ids.length === Object.keys(previous).length && ids.every((id) => next[id] === previous[id])) {
    return
  }
  byTree.set(worktreeId, next)
  merge()
}
