import { app, ipcMain } from 'electron'
import { isCustomFeatureEnabled } from '../../features'
import {
  CUSTOM_LSP_AVAILABLE_CHANNEL,
  CUSTOM_LSP_CHANNEL,
  type CustomLspRequest,
  type CustomLspResponse,
  type CustomLspStatus
} from '../lsp-types'
import {
  availableCustomLspLanguages,
  disposeCustomLspServers,
  handleCustomLspRequest
} from './lsp-manager'

let registered = false

export function registerCustomLsp(): void {
  if (registered) {
    return
  }
  registered = true
  // The switch applies on restart: the renderer reads status once, and requests stay refused while it is off.
  ipcMain.handle(
    CUSTOM_LSP_CHANNEL,
    (_event, request: CustomLspRequest): Promise<CustomLspResponse> | CustomLspResponse =>
      isCustomFeatureEnabled('lsp')
        ? handleCustomLspRequest(request)
        : { ok: false, reason: 'unsupported' }
  )
  ipcMain.on(CUSTOM_LSP_AVAILABLE_CHANNEL, (event) => {
    const enabled = isCustomFeatureEnabled('lsp')
    const status: CustomLspStatus = {
      enabled,
      languages: enabled ? availableCustomLspLanguages() : []
    }
    event.returnValue = status
  })
  app.on('will-quit', disposeCustomLspServers)
}
