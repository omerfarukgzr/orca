export type TabVisit = { worktreeId: string; tabId: string }
export type VisitDirection = 'back' | 'forward'

const MAX_VISITS = 100
const same = (a: TabVisit | undefined, b: TabVisit): boolean =>
  a?.tabId === b.tabId && a.worktreeId === b.worktreeId

/** One layer's visited tabs: a back/forward line like a browser's, plus plain recency for closes. */
export class VisitHistory {
  private line: TabVisit[] = []
  private index = -1
  private recency: string[] = []

  /** Tab ids by last visit, newest at the tail. */
  get recent(): readonly string[] {
    return this.recency
  }

  visit(entry: TabVisit): void {
    this.recency = [...this.recency.filter((id) => id !== entry.tabId), entry.tabId].slice(
      -MAX_VISITS
    )
    if (same(this.line[this.index], entry)) {
      return
    }
    this.line = [...this.line.slice(0, this.index + 1), entry].slice(-MAX_VISITS)
    this.index = this.line.length - 1
  }

  /** Moves to the nearest entry that still exists and is another tab; null (and no move) at the end. */
  step(direction: VisitDirection, isLive: (entry: TabVisit) => boolean): TabVisit | null {
    const delta = direction === 'back' ? -1 : 1
    const current = this.line[this.index]
    for (let i = this.index + delta; i >= 0 && i < this.line.length; i += delta) {
      const entry = this.line[i]
      if (!same(current, entry) && isLive(entry)) {
        this.index = i
        return entry
      }
    }
    return null
  }
}
