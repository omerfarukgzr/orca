// Opens the image Claude shows in a terminal from its transcript, without asking Claude to draw it again.
import type { ChatFindSession } from '../chat-find/types'

export const CLAUDE_IMAGES_LIST_CHANNEL = 'custom:claude-images:list'
export const CLAUDE_IMAGES_READ_CHANNEL = 'custom:claude-images:read'

export type ClaudeImageSession = ChatFindSession

/** One picture of the conversation; `id` is its content's hash. */
export type ClaudeImage = { id: string; width: number; height: number }

export type ClaudeImageBytes = { type: string; bytes: Uint8Array<ArrayBuffer> }

export type ClaudeImagesBridge = {
  /** Newest first. */
  list: (session: ClaudeImageSession) => Promise<ClaudeImage[]>
  read: (session: ClaudeImageSession, id: string) => Promise<ClaudeImageBytes | null>
}

declare global {
  // oxlint-disable-next-line typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface Window {
    orcaClaudeImages?: ClaudeImagesBridge
  }
}
