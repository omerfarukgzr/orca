import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFile } from 'node:child_process'

const VOICE_DIR = path.join(os.homedir(), '.claude', 'voice')
const FLAG_FILE = path.join(VOICE_DIR, 'acik')
const ITEM_ID = 'voice-mode'

const SES = path.join(os.homedir(), '.claude', 'hooks', 'ses.sh')
const NAMES = { macbook: 'MacBook', imac: 'iMac' }
const NEXT = { kapat: 'macbook', macbook: 'imac', imac: 'kapat' }

let timer = null
let last = null

/** Sesin çıktığı Mac: 'macbook' | 'imac' | 'kapat'. Boş dosya eski düzenden kalmadır, bu Mac demektir. */
function current() {
  try {
    const target = fs.readFileSync(FLAG_FILE, 'utf8').trim()
    return NAMES[target] ? target : thisMac()
  } catch {
    return 'kapat'
  }
}

function thisMac() {
  try {
    const file = path.join(os.homedir(), '.config', 'mac-sync', 'ayar.json')
    const name = JSON.parse(fs.readFileSync(file, 'utf8')).cihaz
    return NAMES[name] ? name : 'imac'
  } catch {
    return 'imac'
  }
}

/** ses.sh önce bu Mac'e, sonra öbürüne yazar; öbür Mac kapalıysa düğme onu beklemez. */
function choose(target) {
  return new Promise((resolve) => {
    const child = execFile('/bin/bash', [SES, target], () => resolve())
    child.on('error', () => resolve())
    setTimeout(resolve, 400)
  })
}

async function syncItem(orca, force = false) {
  const now = current()
  if (!force && now === last) {
    return
  }
  last = now
  const on = now !== 'kapat'
  const next = NEXT[now] === 'kapat' ? 'kapatmak' : `${NAMES[NEXT[now]]}'ten okutmak`
  try {
    await orca.host.call('statusBar.update', {
      id: ITEM_ID,
      text: on ? `Ses: ${NAMES[now]}` : 'Ses: Kapalı',
      icon: 'bell',
      tone: on ? 'success' : 'neutral',
      tooltip: `${on ? `Cevaplar ${NAMES[now]}'ten okunuyor` : 'Cevaplar okunmuyor'} — ${next} için tıkla`
    })
  } catch (err) {
    orca.log(`statusBar.update hatası: ${err?.message || err}`)
  }
}

export default function activate(orca) {
  orca.commands.register('toggle', async () => {
    const target = NEXT[current()]
    await choose(target)
    await syncItem(orca, true)
    return target === 'kapat' ? 'Ses kapatıldı' : `Ses ${NAMES[target]}'ten çıkacak`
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
  last = null
}
