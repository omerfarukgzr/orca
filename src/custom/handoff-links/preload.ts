import { contextBridge, ipcRenderer } from 'electron'
import {
  HANDOFF_LINKS_CHANGED_CHANNEL,
  HANDOFF_LINKS_READ_CHANNEL,
  HANDOFF_LINKS_WRITE_CHANNEL,
  type HandoffLinks,
  type HandoffLinksBridge
} from './handoff-links-types'

export function exposeHandoffLinks(): void {
  const bridge: HandoffLinksBridge = {
    read: () => ipcRenderer.invoke(HANDOFF_LINKS_READ_CHANNEL),
    write: (links) => ipcRenderer.invoke(HANDOFF_LINKS_WRITE_CHANNEL, links),
    onChange: (listener) => {
      const handler = (_event: unknown, links: HandoffLinks): void => listener(links)
      ipcRenderer.on(HANDOFF_LINKS_CHANGED_CHANNEL, handler)
      return () => {
        ipcRenderer.removeListener(HANDOFF_LINKS_CHANGED_CHANNEL, handler)
      }
    }
  }
  if (process.contextIsolated) {
    contextBridge.exposeInMainWorld('orcaHandoffLinks', bridge)
  } else {
    window.orcaHandoffLinks = bridge
  }
}
