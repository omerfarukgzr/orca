import { useAppStore } from '@/store/index'
import { isCustomFeatureEnabled } from '../features'
import { useBottomPanelStore } from '../bottom-panel/bottom-panel-store'

const STASH_KEY = 'orca.custom.bottom-panel.hidden-builtins'
const isBuiltinTab = (id: string): boolean => !id.startsWith('plugin:')

/** Built-in right-sidebar tabs may be hidden only while the bottom-panel feature is on. */
export function customBuiltinTabHiding(): boolean {
  return isCustomFeatureEnabled('bottom-panel', useAppStore.getState().settings)
}

/** Upstream lets only plugin tabs hide; the feature adds built-ins while one tab stays shown. */
export function customCanHideTab(
  selected: { id: string; pluginKey?: string } | undefined,
  hidden: readonly string[],
  shownCount: number
): boolean {
  if (!selected || hidden.includes(selected.id)) {
    return false
  }
  return Boolean(selected.pluginKey) || (customBuiltinTabHiding() && shownCount > 1)
}

/** Off: unhide built-in tabs (remembered) and close the bottom panel; on: hide them again. */
export function applyBottomPanelMasterSwitch(on: boolean): void {
  const state = useAppStore.getState()
  if (on) {
    const stashed: unknown = JSON.parse(globalThis.localStorage?.getItem(STASH_KEY) ?? '[]')
    const restore = Array.isArray(stashed) ? stashed.filter((id) => typeof id === 'string') : []
    state.setActivityBarHidden([...new Set([...state.activityBarHidden, ...restore])])
    globalThis.localStorage?.removeItem(STASH_KEY)
    return
  }
  const builtins = state.activityBarHidden.filter(isBuiltinTab)
  globalThis.localStorage?.setItem(STASH_KEY, JSON.stringify(builtins))
  state.setActivityBarHidden(state.activityBarHidden.filter((id) => !isBuiltinTab(id)))
  useBottomPanelStore.getState().close()
}
