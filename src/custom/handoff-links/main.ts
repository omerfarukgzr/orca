import { BrowserWindow, ipcMain } from 'electron'
import { readFileSync, unwatchFile, watchFile } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import {
  HANDOFF_LINKS_CHANGED_CHANNEL,
  HANDOFF_LINKS_FILE,
  HANDOFF_LINKS_READ_CHANNEL,
  HANDOFF_LINKS_WRITE_CHANNEL,
  parseHandoffLinks,
  type HandoffLinks
} from './handoff-links-types'
import { setHostHandoffLinks } from './host-links'
import { recordHandoffLink } from './worker-link'

const file = (): string => join(homedir(), HANDOFF_LINKS_FILE)

function readLinks(): HandoffLinks {
  try {
    return parseHandoffLinks(JSON.parse(readFileSync(file(), 'utf8')))
  } catch {
    // Missing or half-written file: no links until the next write.
    return {}
  }
}

let registered = false

/** Serves orca-devret's link file to the project view and tells every window when it changes.
 * republish sends the tabs whose opener changed to paired Orcas again. */
export function registerHandoffLinks(republish: (tabIds: ReadonlySet<string>) => void): void {
  if (registered) {
    return
  }
  registered = true
  setHostHandoffLinks(readLinks())
  ipcMain.handle(HANDOFF_LINKS_READ_CHANNEL, () => readLinks())
  ipcMain.handle(HANDOFF_LINKS_WRITE_CHANNEL, (_event, links: unknown) => {
    if (!links || typeof links !== 'object') {
      return
    }
    for (const [child, parent] of Object.entries(links as Record<string, unknown>)) {
      if (typeof parent === 'string') {
        recordHandoffLink(child, parent)
      }
    }
  })
  // A stat poll, not fs.watch: the file is replaced by rename and may not exist yet.
  watchFile(file(), { interval: 1500, persistent: false }, () => {
    const links = readLinks()
    for (const window of BrowserWindow.getAllWindows()) {
      if (!window.isDestroyed()) {
        window.webContents.send(HANDOFF_LINKS_CHANGED_CHANNEL, links)
      }
    }
    const changed = setHostHandoffLinks(links)
    if (changed.size > 0) {
      republish(changed)
    }
  })
  process.once('exit', () => unwatchFile(file()))
}
