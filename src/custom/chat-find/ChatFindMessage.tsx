import { useLayoutEffect, useMemo, useRef } from 'react'
import { cn } from '@/lib/class-names'
import { matcherFor, type MatchRange } from './find-matches'
import type { ChatFindQuery, ChatFindRow, ChatFindSession } from './types'
import { useChatFindText } from './use-chat-find'

/** A tool can print 100 KB; only this much on each side of the current match is drawn. */
const DRAWN_CHARS_EACH_SIDE = 8000

type Piece = { key: number; text: string; nth: number | null }

function piecesAround(text: string, ranges: readonly MatchRange[], nth: number): Piece[] {
  const [activeStart, activeEnd] = ranges[nth] ?? [0, 0]
  const from = Math.max(0, activeStart - DRAWN_CHARS_EACH_SIDE)
  const to = Math.min(text.length, activeEnd + DRAWN_CHARS_EACH_SIDE)
  const pieces: Piece[] = from > 0 ? [{ key: -1, text: '…', nth: null }] : []
  let at = from
  ranges.forEach(([start, end], index) => {
    if (start < at || end > to) {
      return
    }
    pieces.push({ key: at, text: text.slice(at, start), nth: null })
    pieces.push({ key: start + 0.5, text: text.slice(start, end), nth: index })
    at = end
  })
  pieces.push({ key: at, text: text.slice(at, to) + (to < text.length ? '…' : ''), nth: null })
  return pieces
}

/** The text of a match Claude does not draw, such as a command's output, scrolled to the match. */
export function ChatFindMessage({
  session,
  row,
  nth,
  query
}: {
  session: ChatFindSession
  row: ChatFindRow
  nth: number
  query: ChatFindQuery
}): React.JSX.Element {
  const text = useChatFindText(session, row.id)
  const ranges = useMemo(() => (text === null ? [] : matcherFor(query)(text)), [query, text])
  const pieces = useMemo(
    () => (text === null ? [] : piecesAround(text, ranges, nth)),
    [nth, ranges, text]
  )
  const activeRef = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'center' })
  }, [pieces])

  return (
    <div
      className={cn(
        'scrollbar-sleek max-h-40 overflow-y-auto border-t border-border px-3 py-2 text-xs leading-relaxed break-words whitespace-pre-wrap select-text',
        row.from === 'tool' && 'font-mono'
      )}
    >
      {pieces.map((piece) =>
        piece.nth === null ? (
          piece.text
        ) : (
          <mark
            key={piece.key}
            ref={piece.nth === nth ? activeRef : undefined}
            className={cn(
              'rounded-[2px] text-foreground',
              piece.nth === nth
                ? 'bg-search-match/80 dark:bg-search-match/60'
                : 'bg-search-match/45 dark:bg-search-match/25'
            )}
          >
            {piece.text}
          </mark>
        )
      )}
    </div>
  )
}
