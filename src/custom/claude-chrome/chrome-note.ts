import { execFile } from 'node:child_process'
import { BrowserWindow, ipcMain, shell } from 'electron'
import { bridgeExtensionDir, syncBridgeCopy } from './bridge-extension-path'
import {
  CLAUDE_CHROME_BRIDGE_CHANGED_CHANNEL,
  CLAUDE_CHROME_BRIDGE_INSTALL_CHANNEL,
  CLAUDE_CHROME_BRIDGE_READ_CHANNEL,
  CLAUDE_CHROME_NOTE_CHANGED_CHANNEL,
  CLAUDE_CHROME_NOTE_READ_CHANNEL,
  type ClaudeChromeBridge,
  type ClaudeChromeNote
} from './chrome-note-types'

let note: ClaudeChromeNote = null
let registered = false
let bridge: () => ClaudeChromeBridge = () => ({ state: 'missing', version: null, copyError: null })
let lastBridge: string | null = null

function broadcast(channel: string, value: unknown): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) {
      window.webContents.send(channel, value)
    }
  }
}

/** The "Chrome'a ekle" step: the bridge's folder selected in Finder, Chrome on its extensions page.
 *  The folder is copied again first; when that fails the settings row says why and nothing opens. */
async function showBridgeInstall(): Promise<void> {
  const error = await syncBridgeCopy()
  bridgeChanged()
  if (error) {
    return
  }
  shell.showItemInFolder(bridgeExtensionDir())
  // Chrome only: chrome://extensions means nothing to another browser. A Mac without Chrome just gets Finder.
  await new Promise<void>((resolve) => {
    execFile('/usr/bin/open', ['-b', 'com.google.Chrome', 'chrome://extensions'], () => resolve())
  })
}

export function registerClaudeChromeNote(readBridge: () => ClaudeChromeBridge): void {
  bridge = readBridge
  if (registered) {
    return
  }
  registered = true
  ipcMain.handle(CLAUDE_CHROME_NOTE_READ_CHANNEL, () => note)
  ipcMain.handle(CLAUDE_CHROME_BRIDGE_READ_CHANNEL, () => bridge())
  ipcMain.handle(CLAUDE_CHROME_BRIDGE_INSTALL_CHANNEL, () => showBridgeInstall())
}

export function setClaudeChromeNote(next: ClaudeChromeNote): void {
  if (note?.text === next?.text && note?.state === next?.state && note?.action === next?.action) {
    return
  }
  note = next
  broadcast(CLAUDE_CHROME_NOTE_CHANGED_CHANNEL, note)
}

/** Tells the settings row when the bridge connects, says hello or goes away. */
export function bridgeChanged(): void {
  const now = bridge()
  const key = `${now.state}:${now.version ?? ''}:${now.copyError ?? ''}`
  if (key === lastBridge) {
    return
  }
  lastBridge = key
  broadcast(CLAUDE_CHROME_BRIDGE_CHANGED_CHANNEL, now)
}
