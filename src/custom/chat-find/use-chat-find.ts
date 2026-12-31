import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ChatFindQuery, ChatFindResult, ChatFindRow, ChatFindSession } from './types'

/** The current match: which row, which of its matches, and how many times the user went to one. */
export type Spot = { row: number; nth: number; visit: number }

const FIRST: Spot = { row: 0, nth: 0, visit: 0 }
const NO_ROWS: readonly ChatFindRow[] = []

type Answer = { query: ChatFindQuery; session: ChatFindSession; result: ChatFindResult }

export type ChatFindResults = {
  /** The query the rows answer; it trails the typed one while a search runs. */
  shownQuery: ChatFindQuery | null
  rows: readonly ChatFindRow[]
  total: number
  /** One-based place of the current match among all of them. */
  position: number
  spot: Spot
  problem: 'too-slow' | 'failed' | null
  step: (direction: 'next' | 'previous') => void
  stepRow: (by: 1 | -1) => void
  openRow: (rowId: string) => void
}

export function useChatFind(
  session: ChatFindSession,
  query: ChatFindQuery | null,
  isOpen: boolean
): ChatFindResults {
  const [answer, setAnswer] = useState<Answer | null>(null)
  const [spot, setSpot] = useState(FIRST)

  useEffect(() => {
    if (!isOpen || !query) {
      return
    }
    let current = true
    void window.orcaChatFind?.search(session, query).then((result) => {
      if (current) {
        setAnswer({ query, session, result })
        setSpot(FIRST)
      }
    })
    return () => {
      current = false
    }
  }, [isOpen, query, session])

  // An answer for another conversation, or for a query since emptied, is not shown.
  const shown = query?.query && answer?.query.query && answer.session === session ? answer : null
  const found = shown?.result.state === 'found' ? shown.result : null
  const rows = found?.rows ?? NO_ROWS
  const before = useMemo(() => {
    let sum = 0
    return rows.map(({ count }) => {
      const start = sum
      sum += count
      return start
    })
  }, [rows])

  const step = useCallback(
    (direction: 'next' | 'previous') =>
      setSpot((spot) => {
        const { row, nth } = spot
        const count = rows[row]?.count
        if (count === undefined) {
          return FIRST
        }
        const visit = spot.visit + 1
        // The match the search opened on is only shown as found; the first step goes to it.
        if (spot.visit === 0) {
          return { row, nth, visit }
        }
        if (direction === 'next') {
          return nth + 1 < count
            ? { row, nth: nth + 1, visit }
            : { row: (row + 1) % rows.length, nth: 0, visit }
        }
        if (nth > 0) {
          return { row, nth: nth - 1, visit }
        }
        const previous = (row + rows.length - 1) % rows.length
        return { row: previous, nth: rows[previous].count - 1, visit }
      }),
    [rows]
  )
  const stepRow = useCallback(
    (by: 1 | -1) =>
      setSpot(({ row, visit }) => ({
        row: Math.max(0, Math.min(rows.length - 1, row + by)),
        nth: 0,
        visit: visit + 1
      })),
    [rows]
  )
  const openRow = useCallback(
    (rowId: string) =>
      setSpot(({ visit }) => ({
        row: Math.max(
          0,
          rows.findIndex(({ id }) => id === rowId)
        ),
        nth: 0,
        visit: visit + 1
      })),
    [rows]
  )

  return {
    shownQuery: shown?.query ?? null,
    rows,
    total: found?.total ?? 0,
    position: rows.length > 0 ? before[spot.row] + spot.nth + 1 : 0,
    spot,
    problem: shown && shown.result.state !== 'found' ? shown.result.state : null,
    step,
    stepRow,
    openRow
  }
}

/** The opened row's whole text; null while it loads. */
export function useChatFindText(
  session: ChatFindSession,
  rowId: string | undefined
): string | null {
  const [loaded, setLoaded] = useState<{ rowId: string; text: string } | null>(null)
  useEffect(() => {
    if (rowId === undefined) {
      return
    }
    let current = true
    void window.orcaChatFind?.text(session, rowId).then((text) => {
      if (current) {
        setLoaded({ rowId, text: text ?? '' })
      }
    })
    return () => {
      current = false
    }
  }, [rowId, session])
  return loaded && loaded.rowId === rowId ? loaded.text : null
}
