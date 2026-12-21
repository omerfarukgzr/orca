// Orca Chrome köprüsü (Orca's Chrome bridge). Orca listens on ws://127.0.0.1:5200/ext while its
// "Chrome da hesabı izlesin" switch is on; this worker dials it on every start and every 30 s,
// says hello with its version, and answers Orca's claude.ai session commands (session.js).
// Nothing else is read or sent.
import { handleSession, isSessionCommand } from './session.js'

const PORT = 5200
const ALARM = 'orca-baglan'
// A probe or a socket that never answers must not stop the next alarm from trying again.
const PROBE_TIMEOUT_MS = 5000
const OPEN_TIMEOUT_MS = 10000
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
      cache: 'no-store',
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS)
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
  let up = false
  try {
    up = await listening()
  } finally {
    probing = false
  }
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
  // A socket stuck connecting would block every later try (readyState CONNECTING counts as live).
  ws.opener = setTimeout(() => {
    if (ws.readyState !== WebSocket.OPEN) {
      drop(ws)
    }
  }, OPEN_TIMEOUT_MS)
  ws.onopen = () => {
    clearTimeout(ws.opener)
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
  ws.onclose = () => drop(ws)
}

function drop(ws) {
  clearTimeout(ws.opener)
  clearInterval(ws.pinger)
  if (socket === ws) {
    socket = null
  }
  try {
    ws.close()
  } catch {
    // already closed
  }
}

// Every way the worker starts dials Orca and makes sure the 30 s alarm exists. The listeners are added
// synchronously at the top level, so Chrome finds them on every start, including the one an alarm wakes.
function ensureAlarm() {
  return chrome.alarms
    .get(ALARM)
    .then((a) => a || chrome.alarms.create(ALARM, { periodInMinutes: 0.5 }))
    .catch(() => {})
}
function wake() {
  void ensureAlarm()
  void connect()
}
chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === ALARM) {
    void connect()
  }
})
chrome.runtime.onStartup.addListener(wake)
chrome.runtime.onInstalled.addListener(wake)
wake()
