import { create } from 'zustand'
import type { Tab } from '../../shared/workspace-layout/tab-groups/tab-types'
import type { HandoffRow } from './project-view-model'

const STORAGE_KEY = 'orca.custom.handoffFolds'
/** Closed openers stay in the list so ⌘⇧T brings them back folded; the oldest drop out. */
const MAX_REMEMBERED = 200

function readFolds(): readonly string[] {
  try {
    const raw: unknown = JSON.parse(globalThis.localStorage?.getItem(STORAGE_KEY) ?? '[]')
    return Array.isArray(raw) ? raw.filter((id) => typeof id === 'string') : []
  } catch {
    return []
  }
}

type HandoffFoldState = {
  /** Terminal tab ids of the openers whose handoffs are folded away. */
  folded: readonly string[]
  toggle: (openerId: string) => void
}

export const useHandoffFoldStore = create<HandoffFoldState>((set, get) => ({
  folded: readFolds(),
  toggle: (openerId) => {
    const { folded } = get()
    const next = folded.includes(openerId)
      ? folded.filter((id) => id !== openerId)
      : [...folded, openerId].slice(-MAX_REMEMBERED)
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(next))
    set({ folded: next })
  }
}))

/** `handoffs`: every handoff under the row, for its toggle; 0 draws none. */
export type FoldableHandoffRow = HandoffRow & { handoffs: number; folded: boolean }

/** Leaves out the rows under a folded opener, except the ones `keep` names. A kept row has no toggle of its
 * own, since its handoffs are folded with it. */
export function foldHandoffRows(
  rows: readonly HandoffRow[],
  isFolded: (tab: Tab) => boolean,
  keep: (tab: Tab) => boolean
): FoldableHandoffRow[] {
  const shown: FoldableHandoffRow[] = []
  const openers: { folded: boolean; shown: boolean }[] = []
  rows.forEach((row, i) => {
    openers.length = row.depth
    const under = openers.some((opener) => opener.folded)
    const visible = !under || keep(row.tab)
    const end = rows.findIndex((next, j) => j > i && next.depth <= row.depth)
    const handoffs = (end === -1 ? rows.length : end) - i - 1
    const folded = handoffs > 0 && isFolded(row.tab)
    if (visible) {
      const depth = openers.filter((opener) => opener.shown).length
      shown.push({ ...row, depth, handoffs: under ? 0 : handoffs, folded })
    }
    openers.push({ folded, shown: visible })
  })
  // The branch line ends at the last row still shown.
  return shown.map((row, i) => {
    const next = shown.slice(i + 1).find((other) => other.depth <= row.depth)
    return { ...row, last: row.depth > 0 && next?.depth !== row.depth }
  })
}
