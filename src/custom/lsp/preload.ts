import { contextBridge, ipcRenderer } from 'electron'
import {
  CUSTOM_LSP_AVAILABLE_CHANNEL,
  CUSTOM_LSP_CHANNEL,
  type CustomLspBridge,
  type CustomLspStatus
} from './lsp-types'

export function exposeCustomLsp(): void {
  const bridge: CustomLspBridge = {
    request: (request) => ipcRenderer.invoke(CUSTOM_LSP_CHANNEL, request),
    status: (): CustomLspStatus => ipcRenderer.sendSync(CUSTOM_LSP_AVAILABLE_CHANNEL)
  }
  if (process.contextIsolated) {
    contextBridge.exposeInMainWorld('orcaCustomLsp', bridge)
  } else {
    window.orcaCustomLsp = bridge
  }
}
