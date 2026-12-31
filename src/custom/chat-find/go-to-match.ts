import type { IBufferLine, Terminal } from '@xterm/xterm'
import type { MatchRange } from './find-matches'
import {
  conversationRows,
  halfScreensTo,
  matchOnScreen,
  type MarkedCells,
  type ScreenRow
} from './on-screen'
import type { ChatFindPlaces } from './types'

const PAGE_UP = '\x1b[5~'
const PAGE_DOWN = '\x1b[6~'
/** Claude scrolls half a screen a key; this many go in one write on the way to a far match. */
const MOST_KEYS_AT_ONCE = 20
/** Claude draws a scroll in pieces; near the match the screen is read once they stop. */
const DRAWN_AFTER_MS = 20
const NOT_DRAWN_AFTER_MS = 400

export type DrawnMatch = {
  terminal: Terminal
  text: string
  range: MatchRange
  placesOf: (rows: string[]) => Promise<ChatFindPlaces>
}

export type GoToMatch = DrawnMatch & {
  /** Whether the search bar lies over this screen row. */
  isCovered: (row: number) => boolean
  signal: AbortSignal
}

/** Scrolls Claude to the match. `not-drawn` where Claude does not show that text in the conversation. */
export async function goToMatch({
  terminal,
  text,
  range,
  placesOf,
  isCovered,
  signal
}: GoToMatch): Promise<'shown' | 'not-drawn' | 'stopped'> {
  let direction = -1
  let sent = 0
  let mostKeys = MOST_KEYS_AT_ONCE
  let hasUncovered = false
  for (;;) {
    const rows = readScreen(terminal)
    const { target, places } = await placesOf(rows.map((row) => row.text))
    if (signal.aborted || terminal.buffer.active.type !== 'alternate') {
      return 'stopped'
    }
    if (target === null) {
      return 'not-drawn'
    }
    const cells = matchOnScreen(rows, text, range, { target, places })
    if (cells) {
      if (hasUncovered || !cells[0] || !isCovered(cells[0].row)) {
        return 'shown'
      }
      hasUncovered = true
      if (!(await scroll(terminal, rows, -1, 1))) {
        return 'shown'
      }
      continue
    }
    const away = halfScreensTo(places, target)
    if (away === 0) {
      return 'not-drawn'
    }
    const next = away === null ? direction : Math.sign(away)
    if (sent > 0 && next !== direction) {
      if (sent === 1) {
        return 'not-drawn'
      }
      // Went past it.
      mostKeys = Math.floor(sent / 2)
    }
    direction = next
    sent = Math.max(1, Math.min(mostKeys, Math.floor(Math.abs(away ?? 1) * 0.8)))
    if (!(await scroll(terminal, rows, direction, sent))) {
      return 'not-drawn'
    }
  }
}

/** Where the match is drawn right now. */
export async function drawnCells({
  terminal,
  text,
  range,
  placesOf
}: DrawnMatch): Promise<MarkedCells[]> {
  const rows = readScreen(terminal)
  const { target, places } = await placesOf(rows.map((row) => row.text))
  return (target !== null && matchOnScreen(rows, text, range, { target, places })) || []
}

/** False once the conversation has no more in that direction. */
async function scroll(
  terminal: Terminal,
  before: readonly ScreenRow[],
  direction: number,
  keys: number
): Promise<boolean> {
  const wasDrawn = conversationText(before)
  terminal.input((direction < 0 ? PAGE_UP : PAGE_DOWN).repeat(keys), false)
  // A working Claude also draws on its own, so one unchanged screen does not mean the end.
  for (let look = 0; look < 3; look++) {
    // Far from the match a half-drawn screen still tells which way to go on.
    await nextDrawn(terminal, keys < MOST_KEYS_AT_ONCE ? DRAWN_AFTER_MS : 0)
    if (conversationText(readScreen(terminal)) !== wasDrawn) {
      return true
    }
  }
  return false
}

function nextDrawn(terminal: Terminal, drawnAfterMs: number): Promise<void> {
  return new Promise((resolve) => {
    let drawn: number | undefined
    const done = (): void => {
      writes.dispose()
      window.clearTimeout(drawn)
      window.clearTimeout(notDrawn)
      resolve()
    }
    const notDrawn = window.setTimeout(done, NOT_DRAWN_AFTER_MS)
    const writes = terminal.onWriteParsed(() => {
      window.clearTimeout(drawn)
      drawn = window.setTimeout(done, drawnAfterMs)
    })
  })
}

/** Without the lowest rows, where Claude counts new messages while the rest stands still. */
function conversationText(rows: readonly ScreenRow[]): string {
  const texts = rows.map(({ text }) => text)
  const { from, to } = conversationRows(texts)
  return texts.slice(from, to - 2).join('\n')
}

function readScreen(terminal: Terminal): ScreenRow[] {
  const buffer = terminal.buffer.active
  return Array.from({ length: terminal.rows }, (_, row) =>
    readRow(buffer.getLine(buffer.viewportY + row), terminal.cols)
  )
}

function readRow(line: IBufferLine | undefined, width: number): ScreenRow {
  let text = ''
  const columns: number[] = []
  for (let column = 0; line && column < width; column++) {
    const cell = line.getCell(column)
    // The second half of a wide character.
    if (!cell || cell.getWidth() === 0) {
      continue
    }
    const drawn = cell.getChars() || ' '
    text += drawn
    for (let unit = 0; unit < drawn.length; unit++) {
      columns.push(column)
    }
  }
  return { text, columns }
}
