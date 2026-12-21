import { contextBridge, ipcRenderer } from 'electron'
import {
  CLAUDE_CHROME_BRIDGE_CHANGED_CHANNEL,
  CLAUDE_CHROME_BRIDGE_INSTALL_CHANNEL,
  CLAUDE_CHROME_BRIDGE_READ_CHANNEL,
  CLAUDE_CHROME_NOTE_CHANGED_CHANNEL,
  CLAUDE_CHROME_NOTE_READ_CHANNEL,
  type ClaudeChromeBridge,
  type ClaudeChromeNote,
  type ClaudeChromeNoteBridge
} from './chrome-note-types'

function subscribe<T>(channel: string, listener: (value: T) => void): () => void {
  const handler = (_event: unknown, value: T): void => listener(value)
  ipcRenderer.on(channel, handler)
  return () => {
    ipcRenderer.removeListener(channel, handler)
  }
}

export function exposeClaudeChromeNote(): void {
  const bridge: ClaudeChromeNoteBridge = {
    read: () => ipcRenderer.invoke(CLAUDE_CHROME_NOTE_READ_CHANNEL),
    onChange: (listener) =>
      subscribe<ClaudeChromeNote>(CLAUDE_CHROME_NOTE_CHANGED_CHANNEL, listener),
    readBridge: () => ipcRenderer.invoke(CLAUDE_CHROME_BRIDGE_READ_CHANNEL),
    onBridgeChange: (listener) =>
      subscribe<ClaudeChromeBridge>(CLAUDE_CHROME_BRIDGE_CHANGED_CHANNEL, listener),
    installBridge: () => ipcRenderer.invoke(CLAUDE_CHROME_BRIDGE_INSTALL_CHANNEL)
  }
  if (process.contextIsolated) {
    contextBridge.exposeInMainWorld('orcaClaudeChrome', bridge)
  } else {
    window.orcaClaudeChrome = bridge
  }
}
