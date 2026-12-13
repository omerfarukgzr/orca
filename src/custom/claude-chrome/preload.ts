import { contextBridge, ipcRenderer } from 'electron'
import {
  CLAUDE_CHROME_NOTE_CHANGED_CHANNEL,
  CLAUDE_CHROME_NOTE_READ_CHANNEL,
  type ClaudeChromeNote,
  type ClaudeChromeNoteBridge
} from './chrome-note-types'

export function exposeClaudeChromeNote(): void {
  const bridge: ClaudeChromeNoteBridge = {
    read: () => ipcRenderer.invoke(CLAUDE_CHROME_NOTE_READ_CHANNEL),
    onChange: (listener) => {
      const handler = (_event: unknown, note: ClaudeChromeNote): void => listener(note)
      ipcRenderer.on(CLAUDE_CHROME_NOTE_CHANGED_CHANNEL, handler)
      return () => {
        ipcRenderer.removeListener(CLAUDE_CHROME_NOTE_CHANGED_CHANNEL, handler)
      }
    }
  }
  if (process.contextIsolated) {
    contextBridge.exposeInMainWorld('orcaClaudeChrome', bridge)
  } else {
    window.orcaClaudeChrome = bridge
  }
}
