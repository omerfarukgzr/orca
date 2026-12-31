// Find over a Claude tab's whole conversation, read from its transcript. Safe for main, preload and renderer.
import type { RowPlace } from './on-screen'

export const CHAT_FIND_SEARCH_CHANNEL = 'custom:chat-find:search'
export const CHAT_FIND_TEXT_CHANNEL = 'custom:chat-find:text'
export const CHAT_FIND_PLACES_CHANNEL = 'custom:chat-find:places'

export type ChatFindSession = {
  paneKey: string
  /** Null where Orca does not know it yet; main then asks the running Claude. */
  sessionId: string | null
  transcriptPath?: string
}

export type ChatFindQuery = {
  query: string
  caseSensitive: boolean
  regex: boolean
  /** Also search tool calls and their output. */
  tools: boolean
}

/** One message or tool step holding matches. */
export type ChatFindRow = {
  id: string
  from: 'user' | 'assistant' | 'tool'
  /** The tool's name, for a tool row. */
  tool?: string
  at: number | null
  count: number
  /** The line of the first match, cut around it. */
  before: string
  match: string
  after: string
}

export type ChatFindResult =
  /** Newest first. An empty query only reads the transcript ahead of the first search. */
  | { state: 'found'; total: number; rows: ChatFindRow[] }
  | { state: 'too-slow' }
  | { state: 'failed' }

/** Where a match and the rows Claude has drawn stand in the conversation. */
export type ChatFindPlaces = { target: number | null; places: RowPlace[] }

export type ChatFindBridge = {
  search: (session: ChatFindSession, query: ChatFindQuery) => Promise<ChatFindResult>
  /** A row's whole text; null once the transcript no longer holds it. */
  text: (session: ChatFindSession, rowId: string) => Promise<string | null>
  /** Reads nothing new: it answers from the transcript as `search` or `text` last read it. */
  places: (
    session: ChatFindSession,
    rowId: string,
    offset: number,
    screen: string[]
  ) => Promise<ChatFindPlaces>
}

declare global {
  // oxlint-disable-next-line typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface Window {
    orcaChatFind?: ChatFindBridge
  }
}
