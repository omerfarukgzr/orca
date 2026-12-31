import { bare, conversationRows, type RowPlace } from './on-screen'
import type { IndexedText } from './transcript-index'

/** Shorter row parts ("Ran 6 shell commands") stand in too many places to tell one. */
const TELLING_CHARS = 14
/** Table cells, and a panel beside the conversation, share a row with other text. */
const ROW_PARTS = /\s{3,}|[│┃]/

/** The conversation as one run of bare characters, to tell which part of it a screen shows. */
export class ConversationMap {
  private run = ''
  private starts = new Map<string, number>()
  private added = 0

  constructor(private readonly texts: readonly IndexedText[]) {}

  /** The place of a text's `offset`-th character; a tool's text stands where it ran. */
  placeOf(id: string, offset: number): number | null {
    this.addNew()
    const start = this.starts.get(id)
    const source = this.texts.find((text) => text.id === id)
    if (start === undefined || !source) {
      return null
    }
    return start + (source.from === 'tool' ? 0 : bare(source.text.slice(0, offset)).length)
  }

  /** The rows that can stand in one place only, top to bottom. */
  placesOf(rows: readonly string[]): RowPlace[] {
    this.addNew()
    const { from, to } = conversationRows(rows)
    const places: RowPlace[] = []
    for (let row = from; row < to; row++) {
      let drawnBefore = 0
      for (const part of rows[row].split(ROW_PARTS).map(bare)) {
        const at = part.length >= TELLING_CHARS ? this.onlyPlaceOf(part) : null
        if (at !== null) {
          places.push({ row, at: at - drawnBefore })
          break
        }
        drawnBefore += part.length
      }
    }
    return withoutStrays(places)
  }

  private onlyPlaceOf(part: string): number | null {
    const at = this.run.indexOf(part)
    return at !== -1 && !this.run.includes(part, at + 1) ? at : null
  }

  private addNew(): void {
    // The transcript was rewritten from its start.
    if (this.texts.length < this.added) {
      this.run = ''
      this.starts.clear()
      this.added = 0
    }
    const parts: string[] = []
    let length = this.run.length
    for (; this.added < this.texts.length; this.added++) {
      const { id, from, text } = this.texts[this.added]
      this.starts.set(id, length)
      if (from !== 'tool') {
        const part = bare(text)
        parts.push(part)
        length += part.length
      }
    }
    if (parts.length > 0) {
      this.run += parts.join('')
    }
  }
}

/** Keeps the longest run in reading order: a tool's output can quote a message from elsewhere. */
function withoutStrays(places: readonly RowPlace[]): RowPlace[] {
  const best: { length: number; previous: number }[] = []
  let end = -1
  for (const [index, { at }] of places.entries()) {
    let length = 1
    let previous = -1
    for (let earlier = 0; earlier < index; earlier++) {
      if (places[earlier].at < at && best[earlier].length >= length) {
        length = best[earlier].length + 1
        previous = earlier
      }
    }
    best.push({ length, previous })
    if (end === -1 || length > best[end].length) {
      end = index
    }
  }
  const kept: RowPlace[] = []
  for (let index = end; index !== -1; index = best[index].previous) {
    kept.unshift(places[index])
  }
  return kept
}
