import { contextBridge, ipcRenderer } from 'electron'
import {
  SPEAKING_CHANGED_CHANNEL,
  SPEAKING_READ_CHANNEL,
  type Speaking,
  type SpeakingBridge
} from './types'

export function exposeSpeaking(): void {
  const bridge: SpeakingBridge = {
    read: () => ipcRenderer.invoke(SPEAKING_READ_CHANNEL),
    onChange: (listener) => {
      const handler = (_event: unknown, speaking: Speaking | null): void => listener(speaking)
      ipcRenderer.on(SPEAKING_CHANGED_CHANNEL, handler)
      return () => {
        ipcRenderer.removeListener(SPEAKING_CHANGED_CHANNEL, handler)
      }
    }
  }
  if (process.contextIsolated) {
    contextBridge.exposeInMainWorld('orcaSpeaking', bridge)
  } else {
    window.orcaSpeaking = bridge
  }
}
