import { ipcMain } from 'electron'
import { dropWindowMenu, setWindowMenu } from './host-rows'
import { HOST_MENU_CHANNEL, type HostMenu } from './types'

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
}
