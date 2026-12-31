import { ipcMain } from 'electron'
import { customLog } from '../event-log/custom-log'
import type { ImageIndex } from './image-index'
import {
  CLAUDE_IMAGES_LIST_CHANNEL,
  CLAUDE_IMAGES_READ_CHANNEL,
  type ClaudeImage,
  type ClaudeImageSession
} from './types'

/** An index holds only places in the file, so it stays for as long as the chat is likely open. */
const KEEP_INDEX_MS = 60 * 60_000

const indexes = new Map<string, { index: ImageIndex; drop: NodeJS.Timeout }>()
/** The transcript each pane's pictures were last listed from. */
const pathByPane = new Map<string, string>()

async function list({
  paneKey,
  sessionId: knownId,
  transcriptPath
}: ClaudeImageSession): Promise<ClaudeImage[]> {
  try {
    const [{ resolveSessionFilePath }, { ImageIndex }, { locateSession }] = await Promise.all([
      import('../../main/native-chat/session-file-resolver'),
      import('./image-index'),
      import('../chat-find/locate-session')
    ])
    const sessionId = knownId ?? (await locateSession(paneKey))
    const path =
      sessionId &&
      (await resolveSessionFilePath('claude', sessionId, { transcriptPath, hostOnly: true }))
    if (!path) {
      return []
    }
    const kept = indexes.get(path)
    clearTimeout(kept?.drop)
    const index = kept?.index ?? new ImageIndex(path)
    const drop = setTimeout(() => indexes.delete(path), KEEP_INDEX_MS)
    drop.unref()
    indexes.set(path, { index, drop })
    pathByPane.set(paneKey, path)
    await index.refresh()
    return index.newestFirst()
  } catch (error) {
    customLog('claude-images', 'list-failed', { paneKey, error: String(error) })
    return []
  }
}

export function registerClaudeImages(): void {
  ipcMain.handle(CLAUDE_IMAGES_LIST_CHANNEL, (_event, session: ClaudeImageSession) => list(session))
  ipcMain.handle(CLAUDE_IMAGES_READ_CHANNEL, (_event, session: ClaudeImageSession, id: string) =>
    indexes.get(pathByPane.get(session.paneKey) ?? '')?.index.read(id)
  )
}
