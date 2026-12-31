import { contextBridge, ipcRenderer } from 'electron'
import {
  CLAUDE_IMAGES_LIST_CHANNEL,
  CLAUDE_IMAGES_READ_CHANNEL,
  type ClaudeImagesBridge
} from './types'

export function exposeClaudeImages(): void {
  const bridge: ClaudeImagesBridge = {
    list: (session) => ipcRenderer.invoke(CLAUDE_IMAGES_LIST_CHANNEL, session),
    read: (session, id) => ipcRenderer.invoke(CLAUDE_IMAGES_READ_CHANNEL, session, id)
  }
  if (process.contextIsolated) {
    contextBridge.exposeInMainWorld('orcaClaudeImages', bridge)
  } else {
    window.orcaClaudeImages = bridge
  }
}
