import { ipcMain, webContents } from 'electron'
import { setBundleWindow } from '../tab-bundle/bundle-edit-methods'
import { dropWindowMenu, setWindowMenu } from './host-rows'
import {
  BUNDLE_EDIT_CHANNEL,
  BUNDLE_EDIT_DONE_CHANNEL,
  HOST_MENU_CHANNEL,
  type HostMenu
} from './types'

const BUNDLE_EDIT_MS = 5000

/** republish sends the workspaces holding these tabs to paired Orcas again. */
export function registerHostMenu(republish: (tabIds: ReadonlySet<string>) => void): void {
  const watched = new Set<number>()
  const send = (changed: ReadonlySet<string>): void => {
    if (changed.size > 0) {
      republish(changed)
    }
  }
  ipcMain.on(HOST_MENU_CHANNEL, (event, menu: HostMenu) => {
    const { sender } = event
    if (!watched.has(sender.id)) {
      const { id } = sender
      watched.add(id)
      sender.once('destroyed', () => {
        watched.delete(id)
        send(dropWindowMenu(id))
      })
    }
    send(setWindowMenu(sender.id, menu))
  })
  registerBundleEdits()
}

function registerBundleEdits(): void {
  const asked = new Map<number, (made: boolean) => void>()
  let lastId = 0
  setBundleWindow((windowId, edit) => {
    const window = webContents.fromId(windowId)
    if (!window) {
      return Promise.resolve(false)
    }
    const requestId = ++lastId
    return new Promise((resolve) => {
      const timer = setTimeout(() => asked.get(requestId)?.(false), BUNDLE_EDIT_MS)
      asked.set(requestId, (made) => {
        clearTimeout(timer)
        asked.delete(requestId)
        resolve(made)
      })
      window.send(BUNDLE_EDIT_CHANNEL, requestId, edit)
    })
  })
  ipcMain.on(BUNDLE_EDIT_DONE_CHANNEL, (_event, requestId: number, made: boolean) => {
    asked.get(requestId)?.(made)
  })
}
