import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { nativeChatLineDecoderForAgent } from '../../main/native-chat/transcript-decoding/transcript-line-decoder-for-agent'
import { nativeChatDecodedMessages } from '../../main/native-chat/transcript-decoding/transcript-decoded-line'
import { splitTranscriptStreamLines } from '../../main/native-chat/transcript-streaming/transcript-stream-lines'
import { nativeChatFindSource } from '../../shared/native-chat/find/native-chat-find-text'
import type { NativeChatMessage } from '../../shared/native-chat/native-chat-types'
import type { ChatFindRow } from './types'

export type IndexedText = Pick<ChatFindRow, 'id' | 'from' | 'tool' | 'at'> & { text: string }

const READ_CHUNK_BYTES = 1024 * 1024
const decode = nativeChatLineDecoderForAgent('claude')

/** A transcript's searchable texts, oldest first. Images stay out, so 280 MB on disk is about 4 MB here. */
export class TranscriptIndex {
  readonly texts: IndexedText[] = []
  private readonly seen = new Set<string>()
  private readonly toolByCall = new Map<string, string>()
  private offset = 0
  private reading: Promise<void> | null = null

  constructor(readonly path: string) {}

  /** Reads what Claude wrote since the last call. */
  refresh(): Promise<void> {
    this.reading ??= this.readNew().finally(() => {
      this.reading = null
    })
    return this.reading
  }

  private async readNew(): Promise<void> {
    const { size } = await stat(this.path)
    if (size < this.offset) {
      this.texts.length = 0
      this.seen.clear()
      this.toolByCall.clear()
      this.offset = 0
    }
    if (size === this.offset) {
      return
    }
    const stream = createReadStream(this.path, {
      start: this.offset,
      highWaterMark: READ_CHUNK_BYTES
    })
    for await (const { line, byteLength, terminated } of splitTranscriptStreamLines(stream)) {
      // Claude is still writing this one; the next refresh reads it whole.
      if (!terminated) {
        break
      }
      const fallbackId = `line-${this.offset}`
      this.offset += byteLength
      for (const message of nativeChatDecodedMessages(decode?.(line, fallbackId) ?? null)) {
        this.add(message)
      }
    }
  }

  private add(message: NativeChatMessage): void {
    if (this.seen.has(message.id)) {
      return
    }
    this.seen.add(message.id)
    const { id, timestamp: at } = message
    const prose = nativeChatFindSource(message)
    if (prose && (message.role === 'user' || message.role === 'assistant')) {
      this.texts.push({ id, from: message.role, at, text: prose })
    }
    for (const [index, block] of message.blocks.entries()) {
      if (block.type === 'tool-call') {
        if (block.callId) {
          this.toolByCall.set(block.callId, block.name)
        }
        this.addTool(`${id}:${index}`, block.name, at, toolInputText(block.input))
      } else if (block.type === 'tool-result') {
        const tool = block.callId ? this.toolByCall.get(block.callId) : undefined
        this.addTool(`${id}:${index}`, tool, at, block.output)
      }
    }
  }

  private addTool(id: string, tool: string | undefined, at: number | null, text: string): void {
    if (text.trim()) {
      this.texts.push({ id, from: 'tool', tool, at, text })
    }
  }
}

/** The input's own words: a command or a file's text keeps its line breaks instead of JSON escapes. */
function toolInputText(input: unknown): string {
  if (!input || typeof input !== 'object') {
    return typeof input === 'string' ? input : ''
  }
  return Object.values(input)
    .map((value) => (typeof value === 'string' ? value : JSON.stringify(value)))
    .join('\n')
}
