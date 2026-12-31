import { contextBridge, ipcRenderer } from 'electron'
import {
  CHAT_FIND_PLACES_CHANNEL,
  CHAT_FIND_SEARCH_CHANNEL,
  CHAT_FIND_TEXT_CHANNEL,
  type ChatFindBridge
} from './types'

export function exposeChatFind(): void {
  const bridge: ChatFindBridge = {
    search: (session, query) => ipcRenderer.invoke(CHAT_FIND_SEARCH_CHANNEL, session, query),
    text: (session, rowId) => ipcRenderer.invoke(CHAT_FIND_TEXT_CHANNEL, session, rowId),
    places: (session, rowId, offset, screen) =>
      ipcRenderer.invoke(CHAT_FIND_PLACES_CHANNEL, session, rowId, offset, screen)
  }
  if (process.contextIsolated) {
    contextBridge.exposeInMainWorld('orcaChatFind', bridge)
  } else {
    window.orcaChatFind = bridge
  }
}
