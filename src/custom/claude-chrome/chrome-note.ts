import { BrowserWindow, ipcMain } from 'electron'
import {
  CLAUDE_CHROME_NOTE_CHANGED_CHANNEL,
  CLAUDE_CHROME_NOTE_READ_CHANNEL,
  type ClaudeChromeNote
} from './chrome-note-types'

let note: ClaudeChromeNote = null
let registered = false

export function registerClaudeChromeNote(): void {
  if (registered) {
    return
  }
  registered = true
  ipcMain.handle(CLAUDE_CHROME_NOTE_READ_CHANNEL, () => note)
}

export function setClaudeChromeNote(next: ClaudeChromeNote): void {
  if (note?.text === next?.text && note?.state === next?.state) {
    return
  }
  note = next
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) {
      window.webContents.send(CLAUDE_CHROME_NOTE_CHANGED_CHANNEL, note)
    }
  }
}
