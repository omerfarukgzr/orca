import { create } from 'zustand'
import { useAppStore } from '@/store/index'
import { isCustomFeatureEnabled } from '../features'

const HEIGHT_KEY = 'orca.custom.bottomPanel.height'
export const BOTTOM_PANEL_MIN_HEIGHT = 120
const DEFAULT_HEIGHT = 320

export function clampBottomPanelHeight(height: number, available: number): number {
  const max = Math.max(BOTTOM_PANEL_MIN_HEIGHT, available - BOTTOM_PANEL_MIN_HEIGHT)
  return Math.round(Math.min(Math.max(height, BOTTOM_PANEL_MIN_HEIGHT), max))
}

function readHeight(): number {
  const saved = Number(globalThis.localStorage?.getItem(HEIGHT_KEY))
  return Number.isFinite(saved) && saved >= BOTTOM_PANEL_MIN_HEIGHT ? saved : DEFAULT_HEIGHT
}

type BottomPanelState = {
  /** The plugin panel tab shown at the bottom, or null while the panel is closed. */
  tabKey: string | null
  height: number
  toggle: (tabKey: string) => void
  close: () => void
  setHeight: (height: number) => void
}

export const useBottomPanelStore = create<BottomPanelState>((set, get) => ({
  tabKey: null,
  height: readHeight(),
  toggle: (tabKey) => set({ tabKey: get().tabKey === tabKey ? null : tabKey }),
  close: () => set({ tabKey: null }),
  setHeight: (height) => {
    globalThis.localStorage?.setItem(HEIGHT_KEY, String(height))
    set({ height })
  }
}))

/** `plugin:local.git-panel/log` → `git-panel/log`: the same plugin reinstalled under another publisher keeps its place. */
function panelIdentity(tabKey: string): string {
  return tabKey.replace(/^plugin:[^/.]+\./, '')
}

/** A plugin panel whose sidebar tab is hidden opens at the bottom instead; true when handled. */
export function openPluginPanelAtBottom(tabKey: string): boolean {
  const identity = panelIdentity(tabKey)
  if (
    !useAppStore
      .getState()
      .activityBarHidden.some((hidden) => panelIdentity(hidden) === identity) ||
    !isCustomFeatureEnabled('bottom-panel', useAppStore.getState().settings)
  ) {
    return false
  }
  useBottomPanelStore.getState().toggle(tabKey)
  return true
}
