import { contextBridge, ipcRenderer } from 'electron'
import { HOST_MENU_CHANNEL, type HostMenuBridge } from './types'

export function exposeHostMenu(): void {
  const bridge: HostMenuBridge = {
    publish: (menu) => ipcRenderer.send(HOST_MENU_CHANNEL, menu)
  }
  if (process.contextIsolated) {
    contextBridge.exposeInMainWorld('orcaHostMenu', bridge)
  } else {
    window.orcaHostMenu = bridge
  }
}
