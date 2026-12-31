import { ipcMain } from 'electron'
import { customLog } from '../event-log/custom-log'
import {
  CHAT_FIND_PLACES_CHANNEL,
  CHAT_FIND_SEARCH_CHANNEL,
  CHAT_FIND_TEXT_CHANNEL,
  type ChatFindPlaces,
  type ChatFindQuery,
  type ChatFindResult,
  type ChatFindSession
} from './types'
import type { ConversationMap } from './conversation-map'
import type { TranscriptIndex } from './transcript-index'

/** Long enough to come back to a search, short enough not to keep closed chats in memory. */
const KEEP_INDEX_MS = 5 * 60_000

type KeptIndex = { index: TranscriptIndex; map: ConversationMap; drop: NodeJS.Timeout }

const indexes = new Map<string, KeptIndex>()
/** The transcript each pane's search last read. */
const pathByPane = new Map<string, string>()

/** Null while the conversation has no transcript yet. */
async function readIndex({
  paneKey,
  sessionId: knownId,
  transcriptPath
}: ChatFindSession): Promise<TranscriptIndex | null> {
  const [{ resolveSessionFilePath }, { TranscriptIndex }, { ConversationMap }, { locateSession }] =
    await Promise.all([
      import('../../main/native-chat/session-file-resolver'),
      import('./transcript-index'),
      import('./conversation-map'),
      import('./locate-session')
    ])
  const sessionId = knownId ?? (await locateSession(paneKey))
  if (!sessionId) {
    throw new Error('no conversation found for the pane')
  }
  const path = await resolveSessionFilePath('claude', sessionId, { transcriptPath, hostOnly: true })
  if (!path) {
    return null
  }
  const kept = indexes.get(path)
  clearTimeout(kept?.drop)
  const index = kept?.index ?? new TranscriptIndex(path)
  const drop = setTimeout(() => indexes.delete(path), KEEP_INDEX_MS)
  drop.unref()
  indexes.set(path, { index, map: kept?.map ?? new ConversationMap(index.texts), drop })
  pathByPane.set(paneKey, path)
  await index.refresh()
  return index
}

async function search(session: ChatFindSession, query: ChatFindQuery): Promise<ChatFindResult> {
  try {
    const { searchTexts } = await import('./search-texts')
    return searchTexts((await readIndex(session))?.texts ?? [], query)
  } catch (error) {
    customLog('chat-find', 'search-failed', {
      paneKey: session.paneKey,
      sessionId: session.sessionId,
      error: String(error)
    })
    return { state: 'failed' }
  }
}

function places(
  { paneKey }: ChatFindSession,
  rowId: string,
  offset: number,
  screen: string[]
): ChatFindPlaces {
  const map = indexes.get(pathByPane.get(paneKey) ?? '')?.map
  return { target: map?.placeOf(rowId, offset) ?? null, places: map?.placesOf(screen) ?? [] }
}

export function registerChatFind(): void {
  ipcMain.handle(
    CHAT_FIND_SEARCH_CHANNEL,
    (_event, session: ChatFindSession, query: ChatFindQuery) => search(session, query)
  )
  ipcMain.handle(
    CHAT_FIND_TEXT_CHANNEL,
    async (_event, session: ChatFindSession, rowId: string) => {
      const index = await readIndex(session)
      return index?.texts.find(({ id }) => id === rowId)?.text ?? null
    }
  )
  ipcMain.handle(
    CHAT_FIND_PLACES_CHANNEL,
    (_event, session: ChatFindSession, rowId: string, offset: number, screen: string[]) =>
      places(session, rowId, offset, screen)
  )
}
