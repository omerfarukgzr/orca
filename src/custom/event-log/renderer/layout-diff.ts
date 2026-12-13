// Compares the store's tab/worktree slices before and after one update and names what changed. Pure.
import type { EventData, EventKind } from '../event-log-types'

type TabLike = {
  id: string
  groupId: string
  worktreeId: string
  contentType: string
  label: string
  customLabel?: string | null
}

type GroupLike = {
  id: string
  activeTabId: string | null
}

/** Only the slices the diff reads; reference-equal slices are skipped without looking inside. */
export type LayoutSnapshot = {
  activeWorktreeId: string | null
  activeView: string
  unifiedTabsByWorktree: Record<string, readonly TabLike[] | undefined>
  groupsByWorktree: Record<string, readonly GroupLike[] | undefined>
  activeGroupIdByWorktree: Record<string, string | undefined>
}

export type LayoutChange = {
  kind: EventKind
  event: string
  data: EventData
}

/** A worktree that appears with this many tabs at once is a restore, logged as one line. */
const RESTORE_MIN_TABS = 4

export function pickLayout(state: LayoutSnapshot): LayoutSnapshot {
  return {
    activeWorktreeId: state.activeWorktreeId,
    activeView: state.activeView,
    unifiedTabsByWorktree: state.unifiedTabsByWorktree,
    groupsByWorktree: state.groupsByWorktree,
    activeGroupIdByWorktree: state.activeGroupIdByWorktree
  }
}

export function layoutUnchanged(a: LayoutSnapshot, b: LayoutSnapshot): boolean {
  return (
    a.activeWorktreeId === b.activeWorktreeId &&
    a.activeView === b.activeView &&
    a.unifiedTabsByWorktree === b.unifiedTabsByWorktree &&
    a.groupsByWorktree === b.groupsByWorktree &&
    a.activeGroupIdByWorktree === b.activeGroupIdByWorktree
  )
}

function title(tab: TabLike): string {
  return (tab.customLabel || tab.label || '').slice(0, 80)
}

function tabFacts(tab: TabLike): EventData {
  return {
    tabId: tab.id,
    type: tab.contentType,
    title: title(tab),
    worktree: tab.worktreeId,
    group: tab.groupId
  }
}

function focusedTabId(
  groups: readonly GroupLike[] | undefined,
  activeGroupId: string | undefined
): string | null {
  if (!groups || groups.length === 0) {
    return null
  }
  const group = groups.find((g) => g.id === activeGroupId) ?? groups[0]
  return group.activeTabId
}

function changedKeys<T>(a: Record<string, T>, b: Record<string, T>): string[] {
  if (a === b) {
    return []
  }
  const keys: string[] = []
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (a[key] !== b[key]) {
      keys.push(key)
    }
  }
  return keys
}

function diffTabs(
  worktreeId: string,
  before: readonly TabLike[] | undefined,
  after: readonly TabLike[] | undefined,
  out: LayoutChange[]
): void {
  if (!before && after && after.length >= RESTORE_MIN_TABS) {
    out.push({
      kind: 'tab',
      event: 'restored',
      data: { worktree: worktreeId, count: after.length }
    })
    return
  }
  const prev = new Map((before ?? []).map((tab) => [tab.id, tab]))
  const next = new Map((after ?? []).map((tab) => [tab.id, tab]))
  for (const [id, tab] of next) {
    const old = prev.get(id)
    if (!old) {
      out.push({ kind: 'tab', event: 'opened', data: tabFacts(tab) })
    } else if (old.groupId !== tab.groupId) {
      out.push({
        kind: 'tab',
        event: 'moved',
        data: { ...tabFacts(tab), fromGroup: old.groupId }
      })
    }
  }
  for (const [id, tab] of prev) {
    if (!next.has(id)) {
      out.push({ kind: 'tab', event: 'closed', data: tabFacts(tab) })
    }
  }
}

function diffGroups(
  worktreeId: string,
  before: readonly GroupLike[] | undefined,
  after: readonly GroupLike[] | undefined,
  out: LayoutChange[]
): void {
  // A worktree's first groups come with its first tabs; logging them too would only repeat that.
  if (!before || !after) {
    return
  }
  const prev = new Set(before.map((g) => g.id))
  const next = new Set(after.map((g) => g.id))
  for (const id of next) {
    if (!prev.has(id)) {
      out.push({
        kind: 'tab',
        event: 'group-created',
        data: { worktree: worktreeId, group: id, groups: next.size }
      })
    }
  }
  for (const id of prev) {
    if (!next.has(id)) {
      out.push({
        kind: 'tab',
        event: 'group-removed',
        data: { worktree: worktreeId, group: id, groups: next.size }
      })
    }
  }
}

function tabIndex(
  tabs: Record<string, readonly TabLike[] | undefined>,
  worktreeId: string
): Map<string, TabLike> {
  return new Map((tabs[worktreeId] ?? []).map((tab) => [tab.id, tab]))
}

/** Every change between two snapshots, in the order: worktree, view, tabs, groups, focus. */
export function diffLayout(before: LayoutSnapshot, after: LayoutSnapshot): LayoutChange[] {
  const out: LayoutChange[] = []
  if (layoutUnchanged(before, after)) {
    return out
  }
  if (before.activeWorktreeId !== after.activeWorktreeId) {
    out.push({
      kind: 'worktree',
      event: 'activated',
      data: { from: before.activeWorktreeId, to: after.activeWorktreeId }
    })
  }
  if (before.activeView !== after.activeView) {
    out.push({
      kind: 'view',
      event: 'changed',
      data: { from: before.activeView, to: after.activeView }
    })
  }
  for (const worktreeId of changedKeys(before.unifiedTabsByWorktree, after.unifiedTabsByWorktree)) {
    diffTabs(
      worktreeId,
      before.unifiedTabsByWorktree[worktreeId],
      after.unifiedTabsByWorktree[worktreeId],
      out
    )
  }
  const groupWorktrees = changedKeys(before.groupsByWorktree, after.groupsByWorktree)
  for (const worktreeId of groupWorktrees) {
    diffGroups(
      worktreeId,
      before.groupsByWorktree[worktreeId],
      after.groupsByWorktree[worktreeId],
      out
    )
  }
  const focusWorktrees = new Set([
    ...groupWorktrees,
    ...changedKeys(before.activeGroupIdByWorktree, after.activeGroupIdByWorktree)
  ])
  for (const worktreeId of focusWorktrees) {
    const beforeGroup = before.activeGroupIdByWorktree[worktreeId]
    const afterGroup = after.activeGroupIdByWorktree[worktreeId]
    const from = focusedTabId(before.groupsByWorktree[worktreeId], beforeGroup)
    const to = focusedTabId(after.groupsByWorktree[worktreeId], afterGroup)
    if (beforeGroup !== afterGroup && beforeGroup && afterGroup) {
      out.push({
        kind: 'tab',
        event: 'group-activated',
        data: { worktree: worktreeId, from: beforeGroup, to: afterGroup }
      })
    }
    if (from !== to && to) {
      const tab = tabIndex(after.unifiedTabsByWorktree, worktreeId).get(to)
      out.push({
        kind: 'tab',
        event: 'activated',
        data: {
          worktree: worktreeId,
          tabId: to,
          fromTabId: from,
          ...(tab ? { type: tab.contentType, title: title(tab), group: tab.groupId } : {})
        }
      })
    }
  }
  return out
}
