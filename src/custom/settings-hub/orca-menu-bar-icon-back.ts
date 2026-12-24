// Our own menu bar panel is gone. While it ran it had switched Orca's icon off, so that one comes back once;
// afterwards `showMenuBarIcon` is the user's own choice again.
import { useAppStore } from '@/store/index'
import type { GlobalSettings } from '../../shared/settings/global-settings-types'

const RETIRED_SETTING = 'customMenuBar'

export function orcaIconBackUpdates(settings: object): Record<string, unknown> | null {
  return Reflect.get(settings, RETIRED_SETTING) === true
    ? { [RETIRED_SETTING]: false, showMenuBarIcon: true }
    : null
}

let done = false

function sync(settings: GlobalSettings | null): void {
  const updates = settings && !done ? orcaIconBackUpdates(settings) : null
  if (updates) {
    done = true
    void useAppStore
      .getState()
      .updateSettings(updates as Partial<GlobalSettings>)
      .catch((error: unknown) => console.warn('[settings-hub] menu bar icon not restored:', error))
  }
}

sync(useAppStore.getState().settings)
useAppStore.subscribe((state, previous) => {
  if (state.settings !== previous.settings) {
    sync(state.settings)
  }
})
