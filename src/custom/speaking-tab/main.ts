// Follows the file ses-sira.py (dotfiles, claude/hooks) keeps while it reads a reply aloud, and holds ⌥Esc meanwhile.
import { BrowserWindow, globalShortcut, ipcMain } from 'electron'
import { mkdirSync, readFileSync, watch } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { runProcess } from '@orca/process-host'
import { customLog } from '../event-log/custom-log'
import { isCustomFeatureEnabled } from '../features'
import { SPEAKING_CHANGED_CHANNEL, SPEAKING_READ_CHANNEL, type Speaking } from './types'

const voiceDir = (): string => join(homedir(), '.claude/voice')
const FILE = 'okunan.json'

const MUTE_KEY = 'Alt+Escape'
/** Pressed a moment late, the key would reach Claude and stop its work. */
const MUTE_KEY_LINGER_MS = 3000

let speaking: Speaking | null = null
let expiry: NodeJS.Timeout | undefined
let keyRelease: NodeJS.Timeout | undefined
let registered = false

function readFile(): { speaking: Speaking; endsAt: number } | null {
  try {
    const raw: unknown = JSON.parse(readFileSync(join(voiceDir(), FILE), 'utf8'))
    if (!raw || typeof raw !== 'object') {
      return null
    }
    const { oturum, sekme, bitis }: { oturum?: unknown; sekme?: unknown; bitis?: unknown } = raw
    if (typeof oturum !== 'string' || typeof bitis !== 'number' || bitis * 1000 <= Date.now()) {
      return null
    }
    return {
      speaking: { sessionId: oturum, tabId: typeof sekme === 'string' ? sekme : '' },
      endsAt: bitis * 1000
    }
  } catch {
    // Missing: nothing is being read.
    return null
  }
}

function mute(): void {
  customLog('speaking-tab', 'muted', { sessionId: speaking?.sessionId })
  void runProcess({
    program: '/usr/bin/python3',
    args: [join(homedir(), '.claude/hooks/ses-sira.py'), 'sustur']
  }).catch((error: unknown) => customLog('speaking-tab', 'mute-failed', { error: String(error) }))
}

function holdMuteKey(): void {
  clearTimeout(keyRelease)
  if (speaking) {
    if (!globalShortcut.isRegistered(MUTE_KEY) && !globalShortcut.register(MUTE_KEY, mute)) {
      customLog('speaking-tab', 'mute-key-taken')
    }
  } else {
    keyRelease = setTimeout(() => globalShortcut.unregister(MUTE_KEY), MUTE_KEY_LINGER_MS)
  }
}

function update(): void {
  const next = isCustomFeatureEnabled('speaking-tab') ? readFile() : null
  clearTimeout(expiry)
  if (next) {
    expiry = setTimeout(update, next.endsAt - Date.now() + 1)
  }
  if (next?.speaking.sessionId === speaking?.sessionId) {
    return
  }
  speaking = next?.speaking ?? null
  holdMuteKey()
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) {
      window.webContents.send(SPEAKING_CHANGED_CHANNEL, speaking)
    }
  }
}

export function registerSpeaking(): void {
  if (registered) {
    return
  }
  registered = true
  ipcMain.handle(SPEAKING_READ_CHANNEL, () => speaking)
  if (process.platform !== 'darwin') {
    return
  }
  try {
    // The folder, not the file: each reply replaces the file and removes it at its end.
    mkdirSync(voiceDir(), { recursive: true })
    watch(voiceDir(), { persistent: false }, update).on('error', (error) =>
      customLog('speaking-tab', 'watch-failed', { error: String(error) })
    )
  } catch (error) {
    customLog('speaking-tab', 'watch-failed', { error: String(error) })
    return
  }
  update()
}
