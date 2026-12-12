import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFile } from 'node:child_process'

const VOICE_DIR = path.join(os.homedir(), '.claude', 'voice')
const FLAG_FILE = path.join(VOICE_DIR, 'acik')
const ITEM_ID = 'voice-mode'

let timer = null
let lastOn = null

function isOn() {
  try {
    return fs.existsSync(FLAG_FILE)
  } catch {
    return false
  }
}

function toggleFlag() {
  if (isOn()) {
    try {
      fs.rmSync(FLAG_FILE, { force: true })
    } catch {}
    execFile('/usr/bin/pkill', ['-x', 'say'], () => {})
    return false
  }
  fs.mkdirSync(VOICE_DIR, { recursive: true })
  fs.closeSync(fs.openSync(FLAG_FILE, 'a'))
  return true
}

async function syncItem(orca, force = false) {
  const on = isOn()
  if (!force && on === lastOn) {
    return
  }
  lastOn = on
  try {
    await orca.host.call('statusBar.update', {
      id: ITEM_ID,
      text: on ? 'Sesli: Açık' : 'Sesli: Kapalı',
      icon: 'bell',
      tone: on ? 'success' : 'neutral',
      tooltip: on
        ? 'Sesli mod açık — kapatmak için tıkla (~/.claude/voice/acik)'
        : 'Sesli mod kapalı — açmak için tıkla (~/.claude/voice/acik)'
    })
  } catch (err) {
    orca.log(`statusBar.update hatası: ${err?.message || err}`)
  }
}

export default function activate(orca) {
  orca.commands.register('toggle', async () => {
    const on = toggleFlag()
    await syncItem(orca, true)
    return on ? 'Sesli mod açıldı' : 'Sesli mod kapatıldı'
  })

  void syncItem(orca, true)
  timer = setInterval(() => {
    void syncItem(orca, false)
  }, 2000)
}

export function deactivate() {
  if (timer) {
    clearInterval(timer)
    timer = null
  }
  lastOn = null
}
