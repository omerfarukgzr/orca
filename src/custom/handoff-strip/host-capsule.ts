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
  /** Openers before their own handoffs. */
  handoffs: { parentId: string; record: ClosedTerminal }[]
}

export const newCapsule = (tabId: string): ClosedCapsule => ({
  tabId,
  at: Date.now(),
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

/** After an opener came back: its handoffs come back behind it one by one, linked under it again. `reopen`
 *  answers the new tab's own id. */
export async function reopenHandoffs(
  { tabId, handoffs }: ClosedCapsule,
  openerId: string | undefined,
  reopen: (record: ClosedTerminal) => Promise<string | undefined>
): Promise<void> {
  if (handoffs.length === 0 || !openerId) {
    return
  }
  const newIds = new Map([[tabId, openerId]])
  for (const { parentId, record } of handoffs) {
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
