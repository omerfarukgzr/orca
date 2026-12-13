import { contextBridge, ipcRenderer } from 'electron'
import {
  EVENT_LOG_BATCH_CHANNEL,
  EVENT_LOG_REVEAL_CHANNEL,
  type EventLine,
  type EventLogBridge
} from './event-log-types'

export function exposeEventLog(): void {
  const bridge: EventLogBridge = {
    send: (lines: EventLine[]) => ipcRenderer.send(EVENT_LOG_BATCH_CHANNEL, lines),
    reveal: () => ipcRenderer.invoke(EVENT_LOG_REVEAL_CHANNEL)
  }
  if (process.contextIsolated) {
    contextBridge.exposeInMainWorld('orcaEventLog', bridge)
  } else {
    window.orcaEventLog = bridge
  }
}
