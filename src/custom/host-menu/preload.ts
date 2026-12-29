import { contextBridge, ipcRenderer } from 'electron'
import type { BundleEdit } from '../tab-bundle/bundle-edit'
import {
  BUNDLE_EDIT_CHANNEL,
  BUNDLE_EDIT_DONE_CHANNEL,
  HOST_MENU_CHANNEL,
  type HostMenuBridge
} from './types'

export function exposeHostMenu(): void {
  const bridge: HostMenuBridge = {
    publish: (menu) => ipcRenderer.send(HOST_MENU_CHANNEL, menu),
    onBundleEdit: (apply) => {
      ipcRenderer.on(BUNDLE_EDIT_CHANNEL, (_event, requestId: number, edit: BundleEdit) => {
        ipcRenderer.send(BUNDLE_EDIT_DONE_CHANNEL, requestId, apply(edit))
      })
    }
  }
  if (process.contextIsolated) {
    contextBridge.exposeInMainWorld('orcaHostMenu', bridge)
  } else {
    window.orcaHostMenu = bridge
  }
}
