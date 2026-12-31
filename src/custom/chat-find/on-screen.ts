// Finds a match of the transcript on Claude's drawn screen. Pure; main and renderer both use it.
import type { MatchRange } from './find-matches'

/** Where the start of a row Claude drew stands in the conversation, in bare characters. */
export type RowPlace = { row: number; at: number }

/** The cells of one screen row that hold (part of) a match; `to` is exclusive. */
export type MarkedCells = { row: number; from: number; to: number }

/** One terminal row, with the column each UTF-16 unit of `text` is drawn at. */
export type ScreenRow = { text: string; columns: readonly number[] }

const NOT_BARE = /[^\p{L}\p{N}]+/gu
const BARE = /[\p{L}\p{N}]/u

/** Letters and digits only: Claude draws without Markdown marks, wraps lines and boxes tables. */
export function bare(text: string): string {
  return text.normalize('NFC').replace(NOT_BARE, '')
}

const COMPOSER_EDGE = /^─{10}/

/** The rows holding conversation: not the pinned prompt on top, nor the composer under it. */
export function conversationRows(rows: readonly string[]): { from: number; to: number } {
  const edges = rows.flatMap((row, index) => (COMPOSER_EDGE.test(row) ? [index] : []))
  return { from: 1, to: edges.at(-2) ?? edges.at(-1) ?? rows.length }
}

/** Where a match stands in the conversation, and which of the rows drawn stand where. */
export type ScreenPlaces = { target: number; places: readonly RowPlace[] }

/** Bare characters kept around a match to tell it from the same word elsewhere, widest first. */
const CONTEXT_CHARS = [32, 12, 4, 0]
/** This much of the message around a match tells it on its own. */
const TELLING_CONTEXT_CHARS = 12
/** A boxed table draws its cells side by side, so its rows are only roughly in reading order. */
const LOOSE_ORDER_CHARS = 200
const TABLE_EDGE = /[│┃]/

/** The cells holding the match, on the screen whose rows stand at `places`; null where it is not drawn. */
export function matchOnScreen(
  rows: readonly ScreenRow[],
  text: string,
  [start, end]: MatchRange,
  where: ScreenPlaces
): MarkedCells[] | null {
  const drawn = drawnCharacters(rows)
  const before = bare(text.slice(Math.max(0, start - 400), start))
  const match = bare(text.slice(start, end))
  const after = bare(text.slice(end, end + 400))
  for (const context of CONTEXT_CHARS) {
    const lead = context ? before.slice(-context) : ''
    const tail = after.slice(0, context)
    const wanted = lead + match + tail
    let best: { first: number; off: number } | null = null
    for (
      let at = wanted ? drawn.text.indexOf(wanted) : -1;
      at !== -1;
      at = drawn.text.indexOf(wanted, at + 1)
    ) {
      const first = at + lead.length
      const off = distanceFromPlace(drawn, first, where)
      const isLoose =
        lead.length + tail.length >= TELLING_CONTEXT_CHARS ||
        TABLE_EDGE.test(rows[drawn.rows[at]].text)
      if (off <= (isLoose ? LOOSE_ORDER_CHARS : 0) && (!best || off < best.off)) {
        best = { first, off }
      }
    }
    if (best) {
      return cellsOf(drawn, best.first, best.first + match.length)
    }
  }
  return null
}

/**
 * How many characters a drawn one is from standing at the target. Tool output drawn between two known
 * rows is not part of the conversation's run, so they bound its place rather than give it.
 */
function distanceFromPlace(drawn: Drawn, index: number, { target, places }: ScreenPlaces): number {
  const row = drawn.rows[Math.min(index, drawn.rows.length - 1)]
  const above = places.findLast((place) => place.row <= row)
  const below = places.find((place) => place.row > row)
  const least = Math.max(
    above ? above.at : 0,
    below ? below.at - (drawn.rows.indexOf(below.row) - index) : 0
  )
  const most = Math.min(
    above ? above.at + (index - drawn.rows.indexOf(above.row)) : Infinity,
    below ? below.at : Infinity
  )
  return Math.max(0, least - target, target - most)
}

/** How far the target is, in half screens: negative above, positive below, 0 between the rows shown. */
export function halfScreensTo(places: readonly RowPlace[], target: number): number | null {
  if (places.length === 0) {
    return null
  }
  const first = places[0].at
  const last = places.at(-1)?.at ?? first
  const half = Math.max(last - first, 400) / 2
  if (target < first) {
    return Math.min(-1, Math.round((target - first) / half))
  }
  return target > last ? Math.max(1, Math.round((target - last) / half)) : 0
}

type Drawn = { text: string; rows: number[]; columns: number[] }

function drawnCharacters(rows: readonly ScreenRow[]): Drawn {
  const { from, to } = conversationRows(rows.map(({ text }) => text))
  const drawn: Drawn = { text: '', rows: [], columns: [] }
  for (let row = from; row < to; row++) {
    const { text, columns } = rows[row]
    let at = 0
    for (const character of text) {
      if (BARE.test(character)) {
        const kept = character.normalize('NFC')
        drawn.text += kept
        for (let unit = 0; unit < kept.length; unit++) {
          drawn.rows.push(row)
          drawn.columns.push(columns[at])
        }
      }
      at += character.length
    }
  }
  return drawn
}

function cellsOf(drawn: Drawn, from: number, to: number): MarkedCells[] {
  const cells: MarkedCells[] = []
  for (let at = from; at < to; at++) {
    const [row, column] = [drawn.rows[at], drawn.columns[at]]
    const last = cells.at(-1)
    if (last?.row === row) {
      last.to = column + 1
    } else {
      cells.push({ row, from: column, to: column + 1 })
    }
  }
  return cells
}
