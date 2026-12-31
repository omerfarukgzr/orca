import { useCallback, useEffect, useRef, useState } from 'react'
import type { Terminal } from '@xterm/xterm'
import { matcherFor } from './find-matches'
import { goToMatch, type DrawnMatch } from './go-to-match'
import type { ChatFindQuery, ChatFindRow, ChatFindSession } from './types'
import type { Spot } from './use-chat-find'

export type Trip = { state: 'none' | 'going' | 'not-drawn' } | { state: 'shown'; match: DrawnMatch }

const NO_TRIP: Trip = { state: 'none' }

/** Takes Claude's screen to the match the user went to; a newer match, or `stop`, ends the way there. */
export function useGoToMatch({
  terminal,
  session,
  query,
  row,
  spot,
  isCovered
}: {
  terminal: Terminal
  session: ChatFindSession
  query: ChatFindQuery | null
  row: ChatFindRow | undefined
  spot: Spot
  isCovered: (row: number) => boolean
}): { trip: Trip; stop: () => void } {
  const [trip, setTrip] = useState(NO_TRIP)
  const abortRef = useRef<AbortController | null>(null)
  const rowId = row?.id
  const { nth, visit } = spot

  useEffect(() => {
    if (!rowId || !query || visit === 0) {
      setTrip(NO_TRIP)
      return
    }
    const abort = new AbortController()
    abortRef.current = abort
    setTrip({ state: 'going' })
    void travel().then((end) => {
      if (!abort.signal.aborted) {
        setTrip(end)
      }
    })
    return () => abort.abort()

    async function travel(): Promise<Trip> {
      const bridge = window.orcaChatFind
      const text = rowId && (await bridge?.text(session, rowId))
      const range = text && query ? matcherFor(query)(text, nth + 1)[nth] : undefined
      if (!bridge || !rowId || !text || !range || abort.signal.aborted) {
        return { state: 'not-drawn' }
      }
      const match: DrawnMatch = {
        terminal,
        text,
        range,
        placesOf: (rows) => bridge.places(session, rowId, range[0], rows)
      }
      const end = await goToMatch({ ...match, isCovered, signal: abort.signal })
      return end === 'shown' ? { state: 'shown', match } : { state: 'not-drawn' }
    }
  }, [isCovered, nth, query, rowId, session, terminal, visit])

  const stop = useCallback(() => {
    abortRef.current?.abort()
    setTrip(NO_TRIP)
  }, [])
  return { trip, stop }
}
