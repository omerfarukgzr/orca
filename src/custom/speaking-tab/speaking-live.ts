// Which pane the voice is reading, as its own host names it; every surface compares its tabs with that.
import { useCallback, useSyncExternalStore } from 'react'
import { useAppStore } from '@/store/index'
import { useAppStoreKeyWhen } from '@/store/use-app-store-keys'
import type { AppState } from '@/store/types'
import { parsePaneKey } from '../../shared/workspace-layout/stable-pane-id'
import {
  HOST_TERMINAL_SURFACE_SEPARATOR,
  toHostSessionPaneKey,
  toHostSessionTabId
} from '../../shared/workspace-layout/terminal-surface-id'
import { isCustomFeatureEnabled } from '../features'
import type { Speaking } from './types'

/** Host pane key, or the host tab id alone when no pane is known to show the conversation. */
export type SpeakingSpot = string

let speaking: Speaking | null = null
let started = false
const listeners = new Set<() => void>()

function publish(next: Speaking | null): void {
  speaking = next
  for (const listener of listeners) {
    listener()
  }
}

function subscribe(listener: () => void): () => void {
  const bridge = window.orcaSpeaking
  if (!started && bridge) {
    started = true
    bridge.onChange(publish)
    void bridge.read().then(publish, () => undefined)
  }
  listeners.add(listener)
  return () => listeners.delete(listener)
}

const hostTabId = (tabId: string): string =>
  toHostSessionTabId(tabId).split(HOST_TERMINAL_SURFACE_SEPARATOR)[0] ?? tabId

const tabOfSpot = (spot: SpeakingSpot): string => parsePaneKey(spot)?.tabId ?? spot

export const speaksInTab = (spot: SpeakingSpot | null, tabId: string): boolean =>
  spot !== null && tabOfSpot(spot) === hostTabId(tabId)

export const speaksInPane = (spot: SpeakingSpot | null, paneKey: string): boolean =>
  spot !== null && toHostSessionPaneKey(paneKey) === spot

function findSpot(
  rows: AppState['agentStatusByPaneKey'],
  { sessionId, tabId }: Speaking
): SpeakingSpot | null {
  const spots = [...rows]
    .filter(([, row]) => row.providerSession?.id === sessionId)
    .toSorted(([, a], [, b]) => b.updatedAt - a.updatedAt)
    .map(([paneKey]) => toHostSessionPaneKey(paneKey))
  return spots.find((spot) => tabOfSpot(spot) === tabId) ?? spots[0] ?? (tabId || null)
}

export function useSpeakingSpot(): SpeakingSpot | null {
  const enabled = useAppStore((s) => isCustomFeatureEnabled('speaking-tab', s.settings))
  const now = useSyncExternalStore(subscribe, () => speaking)
  const select = useCallback(
    (rows: AppState['agentStatusByPaneKey']) => (now ? findSpot(rows, now) : null),
    [now]
  )
  return useAppStoreKeyWhen(enabled && now !== null, 'agentStatusByPaneKey', select, null)
}
