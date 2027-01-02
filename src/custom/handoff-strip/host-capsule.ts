// ⌘⇧T on an opener of a paired Mac: the Mac that runs the tabs keeps the closed-tab list, so the handoffs that
// closed with an opener ride on its entry there. The window's own tabs take handoff-group.ts instead.
import type { ClosedTabRecord } from '../../main/runtime/session-tabs/reopen/closed-tab-reopen-stack'
import { customLog } from '../event-log/custom-log'
import { isCustomFeatureEnabled } from '../features'
import { readHandoffLinksFile, recordHandoffLink } from '../handoff-links/worker-link'

/** The other Mac asks for each close on its own, the opener's first; the next one comes well within this. */
const TOGETHER_MS = 5000

export type ClosedTerminal = Extract<ClosedTabRecord, { kind: 'terminal' }>

export type ClosedCapsule = {
  /** The closed tab's own id, which the handoff links name it by. */
  tabId: string
  /** When it closed, or the last of its handoffs did. */
  at: number
  /** The workspace's tabs as they stood when this one closed: overlapping closes end in any order. */
  order: readonly string[]
  /** In the order their closes ended. */
  handoffs: { parentId: string; record: ClosedTerminal }[]
}

export const newCapsule = (tabId: string, order: readonly string[]): ClosedCapsule => ({
  tabId,
  at: Date.now(),
  order,
  handoffs: []
})

/** Puts a handoff on the entry of the opener that just closed; false leaves it an entry of its own. */
export function ridesOnOpener(
  entries: readonly ClosedTabRecord[],
  record: ClosedTabRecord
): boolean {
  if (
    record.kind !== 'terminal' ||
    !record.capsule ||
    entries.length === 0 ||
    !isCustomFeatureEnabled('handoff-strip')
  ) {
    return false
  }
  const { tabId, at } = record.capsule
  const parentId = readHandoffLinksFile()[tabId]
  if (!parentId) {
    return false
  }
  for (const entry of entries) {
    const capsule = entry.kind === 'terminal' ? entry.capsule : undefined
    if (!capsule || at - capsule.at > TOGETHER_MS) {
      continue
    }
    const ids = [capsule.tabId, ...capsule.handoffs.map((handoff) => handoff.record.capsule?.tabId)]
    if (ids.includes(parentId)) {
      if (!ids.includes(tabId)) {
        capsule.handoffs.push({ parentId, record })
        capsule.at = at
      }
      return true
    }
  }
  return false
}

/** As the tabs stood, each opener before its own handoffs. */
export function handoffsInTabOrder({
  tabId,
  order,
  handoffs
}: ClosedCapsule): ClosedCapsule['handoffs'] {
  const placeOf = (id: string | undefined): number => {
    const index = id ? order.indexOf(id) : -1
    return index === -1 ? order.length : index
  }
  const under = (parentId: string): ClosedCapsule['handoffs'] =>
    handoffs
      .filter((handoff) => handoff.parentId === parentId)
      .toSorted((a, b) => placeOf(a.record.capsule?.tabId) - placeOf(b.record.capsule?.tabId))
      .flatMap((handoff) => [handoff, ...under(handoff.record.capsule?.tabId ?? '')])
  return under(tabId)
}

/** After an opener came back: its handoffs come back behind it one by one, linked under it again. `reopen`
 *  answers the new tab's own id. */
export async function reopenHandoffs(
  capsule: ClosedCapsule,
  openerId: string | undefined,
  reopen: (record: ClosedTerminal) => Promise<string | undefined>
): Promise<void> {
  const { tabId, handoffs } = capsule
  if (handoffs.length === 0 || !openerId) {
    return
  }
  const newIds = new Map([[tabId, openerId]])
  for (const { parentId, record } of handoffsInTabOrder(capsule)) {
    try {
      const reopened = await reopen(record)
      if (reopened) {
        newIds.set(record.capsule?.tabId ?? '', reopened)
        recordHandoffLink(reopened, newIds.get(parentId) ?? openerId)
      }
    } catch (error) {
      console.warn('[handoff-strip] a handoff did not reopen:', error)
    }
  }
  customLog('handoff-strip', 'capsule reopened for a paired Mac', {
    count: newIds.size - 1,
    of: handoffs.length
  })
}
