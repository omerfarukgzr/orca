// Host side: a paired Mac's change to the tab groups, made by the window that holds them.
// Electron-free, so runtime code can load it.
import { defineMethod } from '../../main/runtime/rpc/core'
import { TabBundleEdit } from '../../shared/rpc-contract/session-tabs/tab-bundle-params'
import { isCustomFeatureEnabled } from '../features'
import { windowWithTab } from '../host-menu/host-rows'
import { askBundleWindow } from './bundle-window'

export const TAB_BUNDLE_METHODS = [
  defineMethod({
    name: 'tabBundle.edit',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: 'refused' },
    params: TabBundleEdit,
    handler: async ({ edit }) => {
      // Every window has every bundle; a new one is not on a published row yet.
      const windowId = windowWithTab(edit.do === 'join' ? edit.tabs[0] : undefined)
      const made =
        isCustomFeatureEnabled('tab-bundle') &&
        windowId !== undefined &&
        (await askBundleWindow(windowId, edit))
      if (!made) {
        throw new Error('tab_bundle_edit_refused')
      }
      return { ok: true as const }
    }
  })
]
