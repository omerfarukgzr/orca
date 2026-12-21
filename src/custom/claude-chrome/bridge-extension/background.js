// Orca Chrome köprüsü (Orca's Chrome bridge). Orca listens on ws://127.0.0.1:5200/ext while its
// "Chrome da hesabı izlesin" switch is on; this worker dials it on every start and every 30 s,
// says hello with its version, and answers Orca's claude.ai session commands (session.js).
// Nothing else is read or sent.
import { handleSession, isSessionCommand } from './session.js'

const PORT = 5200
const ALARM = 'orca-baglan'
let socket = null
let probing = false

const send = (ws, msg) => {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg))
  }
}

// Chrome writes every refused WebSocket to the extension's error page, and no handler can stop it.
// A refused fetch stays quiet, so the port is probed first; any HTTP answer (a 404) means Orca listens.
async function listening() {
  try {
    await fetch(`http://127.0.0.1:${PORT}/api/ping`, {
      method: 'HEAD',
      mode: 'no-cors',
      cache: 'no-store'
    })
    return true
  } catch {
    return false
  }
}

export async function connect() {
  if ((socket && socket.readyState <= WebSocket.OPEN) || probing) {
    return
  }
  probing = true
  const up = await listening()
  probing = false
  if (!up || socket) {
    return
  }
  let ws
  try {
    ws = new WebSocket(`ws://127.0.0.1:${PORT}/ext`)
  } catch {
    return
  }
  socket = ws
  ws.onopen = () => {
    send(ws, { type: 'hello', ext: 2, version: chrome.runtime.getManifest().version })
    ws.pinger = setInterval(() => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send('ping')
      }
    }, 20000)
  }
  ws.onmessage = async (e) => {
    let m
    try {
      m = JSON.parse(e.data)
    } catch {
      return
    } // "pong"
    if (!m || !isSessionCommand(m.cmd)) {
      return
    }
    send(ws, { type: 'claude_session', rid: m.rid, ...(await handleSession(m)) })
  }
  ws.onerror = () => {} // Orca closed is normal
  ws.onclose = () => {
    clearInterval(ws.pinger)
    if (socket === ws) {
      socket = null
    }
  }
}

function ensureAlarm() {
  chrome.alarms.create(ALARM, { periodInMinutes: 0.5 })
}
chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === ALARM) {
    connect()
  }
})
chrome.runtime.onStartup.addListener(() => {
  ensureAlarm()
  connect()
})
chrome.runtime.onInstalled.addListener(() => {
  ensureAlarm()
  connect()
})
chrome.alarms.get(ALARM).then((a) => {
  if (!a) {
    ensureAlarm()
  }
})
connect()
