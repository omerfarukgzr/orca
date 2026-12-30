// Every change to a group and every look at one: here for this Mac's tabs, at the paired Mac for its own.
import { toast } from 'sonner'
import { create } from 'zustand'
import { getExecutionHostIdForWorktree } from '@/lib/workspace/ownership/worktree-runtime-owner'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { runtimeRpcTargetForAuthorityKey } from '@/runtime/rpc/targets/runtime-client-target'
import { useAppStore } from '@/store/index'
import type { Tab } from '../../shared/workspace-layout/tab-groups/tab-types'
import { toHostSessionTabId } from '../../shared/workspace-layout/terminal-surface-id'
import { publishedRows, subscribePublishedMenus } from '../host-menu/published-menus'
import type { HostMenuFacts } from '../host-menu/types'
import type { HandoffLinks } from '../handoff-links/handoff-links-types'
import { getHandoffLinks } from '../handoff-links/handoff-links-live'
import { isCustomFeatureEnabled } from '../features'
import { bundleAfter, type BundleEdit } from './bundle-edit'
import { applyBundleEdit, findTab, groupOf, moveTabsBeside } from './bundle-order'
import { bundleOf, setTabBundle, useBundleStore, type Bundle } from './bundle-store'

/** The host's rows follow its answer a moment later; until then the edit keeps being drawn from here. */
const ROWS_FOLLOW_MS = 3000

/** Edits on their way to a paired Mac, drawn over what it last published. */
export const usePendingEdits = create<{ edits: readonly BundleEdit[] }>(() => ({ edits: [] }))

export const pairedBundle = (
  rows: ReadonlyMap<string, HostMenuFacts>,
  edits: readonly BundleEdit[],
  entityId: string
): Bundle | undefined =>
  edits.reduce((bundle, edit) => bundleAfter(edit, entityId, bundle), rows.get(entityId)?.bundle)

function pairedTarget(worktreeId: string) {
  const target = runtimeRpcTargetForAuthorityKey(
    getExecutionHostIdForWorktree(useAppStore.getState(), worktreeId)
  )
  return target?.kind === 'environment' ? target : null
}

type BundleSources = {
  saved: Parameters<typeof bundleOf>[0]
  rows: ReadonlyMap<string, HostMenuFacts>
  edits: readonly BundleEdit[]
}

export const bundleReader =
  ({ saved, rows, edits }: BundleSources) =>
  (tab: Tab): Bundle | undefined =>
    tab.isPinned
      ? undefined
      : pairedTarget(tab.worktreeId)
        ? pairedBundle(rows, edits, tab.entityId)
        : bundleOf(saved, tab.entityId)

/** Null while the feature is off: what is saved stays saved, and nothing reads it. */
const bundleSources = (): BundleSources | null =>
  isCustomFeatureEnabled('tab-bundle', useAppStore.getState().settings)
    ? {
        saved: useBundleStore.getState(),
        rows: publishedRows(),
        edits: usePendingEdits.getState().edits
      }
    : null

export function bundleOfTab(tab: Tab | undefined): Bundle | undefined {
  const sources = tab && bundleSources()
  return sources ? bundleReader(sources)(tab) : undefined
}

/** Terminals and pages alike, in the pane's stored order. */
export function membersInOrder(groupId: string, bundleId: string): string[] {
  return (groupOf(groupId)?.tabOrder ?? []).filter(
    (id) => bundleOfTab(findTab(id))?.id === bundleId
  )
}

/** Links that still show: a handoff put in another bundle than its opener's stands there on its own. */
export function linksWithinBundles(
  links: HandoffLinks,
  sources: BundleSources | null = bundleSources()
): HandoffLinks {
  if (!sources) {
    return links
  }
  const { saved, rows, edits } = sources
  const bundleId = (entityId: string): string | undefined =>
    (pairedBundle(rows, edits, entityId) ?? bundleOf(saved, entityId))?.id
  const shown = Object.entries(links).filter(([child, opener]) => {
    const own = bundleId(child)
    return !own || own === bundleId(opener)
  })
  return shown.length === Object.keys(links).length ? links : Object.fromEntries(shown)
}

/** A paired Mac knows only the tabs it published; the rest of its strip lives in this window alone. */
export const canBundle = (tab: Tab): boolean =>
  !tab.isPinned && (!pairedTarget(tab.worktreeId) || publishedRows().has(tab.entityId))

export function editBundles(worktreeId: string, edit: BundleEdit): void {
  const target = pairedTarget(worktreeId)
  if (!target) {
    applyBundleEdit(edit)
    return
  }
  const forget = (): void =>
    usePendingEdits.setState(({ edits }) => ({ edits: edits.filter((other) => other !== edit) }))
  usePendingEdits.setState(({ edits }) => ({ edits: [...edits, edit] }))
  const { place } = edit.do === 'join' ? edit : {}
  const sent =
    edit.do === 'join'
      ? {
          ...edit,
          tabs: edit.tabs.map(toHostSessionTabId),
          ...(place ? { place: { ...place, tab: toHostSessionTabId(place.tab) } } : {})
        }
      : edit
  callRuntimeRpc(target, 'tabBundle.edit', { edit: sent }).then(
    () => setTimeout(forget, ROWS_FOLLOW_MS),
    () => {
      forget()
      toast.error('Grup değiştirilemedi', {
        description: 'Karşı Mac’e ulaşılamadı ya da sekme orada artık yok.',
        id: 'tab-bundle'
      })
    }
  )
}

/** Under a tab in its own bundle: its handoffs, which go where it goes. */
function handoffsBundledWith(tab: Tab, bundleId: string): string[] {
  const links = getHandoffLinks()
  const tabs = useAppStore.getState().unifiedTabsByWorktree[tab.worktreeId] ?? []
  const found = new Set([tab.entityId])
  // A set takes what is added while it is read, so handoffs of handoffs come too.
  for (const opener of found) {
    for (const other of tabs) {
      if (links[other.entityId] === opener && bundleOfTab(other)?.id === bundleId) {
        found.add(other.entityId)
      }
    }
  }
  found.delete(tab.entityId)
  return [...found]
}

export type TabPlace = { tabId: string; side: 'left' | 'right' }

/** Puts a tab in a bundle, or takes it out with null; beside another tab when a place is given. */
export function moveToBundle(tabId: string, bundle: Bundle | null, place?: TabPlace): void {
  const tab = findTab(tabId)
  const own = bundleOfTab(tab)
  if (!tab || !canBundle(tab) || own?.id === bundle?.id) {
    return
  }
  let beside = place && findTab(place.tabId)
  const passed = !bundle && beside ? bundleOfTab(beside) : undefined
  if (place && beside && passed) {
    // Past the whole bundle, its pages too when a terminal steps out of it.
    const members = membersInOrder(beside.groupId, passed.id)
    beside = findTab((place.side === 'left' ? members[0] : members.at(-1)) ?? beside.id)
  }
  editBundles(tab.worktreeId, {
    do: 'join',
    tabs: [tab.entityId, ...(own ? handoffsBundledWith(tab, own.id) : [])],
    bundle,
    ...(place && beside?.groupId === tab.groupId
      ? { place: { tab: beside.entityId, side: place.side } }
      : {})
  })
}

/** A drop: the tab's bundle and its place in the strip, as one change. */
export function placeTab(tab: Tab, bundle: Bundle | null, place: TabPlace): void {
  if (bundleOfTab(tab)?.id === bundle?.id) {
    moveTabsBeside([tab.id], tab.groupId, place.tabId, place.side)
  } else {
    moveToBundle(tab.id, bundle, place)
  }
}

/** A tab sent to another workspace leaves its bundle behind; the strip it is drawn in may not have it yet. */
export function leaveBundle(tab: Tab): void {
  if (!bundleOfTab(tab)) {
    return
  }
  if (pairedTarget(tab.worktreeId)) {
    editBundles(tab.worktreeId, { do: 'join', tabs: [tab.entityId], bundle: null })
  } else {
    setTabBundle(tab.entityId, null)
  }
}

/** The next tab opened in this pane joins the bundle; opening one takes a moment and may fail. */
export function joinNextTab(worktreeId: string, groupId: string, bundle: Bundle): void {
  const read = (): readonly Tab[] => useAppStore.getState().unifiedTabsByWorktree[worktreeId] ?? []
  const known = new Set(read().map((tab) => tab.id))
  const look = (): void => {
    const opened = read().find(
      (tab) => tab.groupId === groupId && !known.has(tab.id) && canBundle(tab)
    )
    if (opened) {
      end()
      // Not inside the store's own notification.
      queueMicrotask(() => moveToBundle(opened.id, bundle))
    }
  }
  const stops = [useAppStore.subscribe(look), subscribePublishedMenus(look)]
  const stop = (): void => stops.forEach((unsubscribe) => unsubscribe())
  const timer = setTimeout(stop, 15_000)
  const end = (): void => {
    clearTimeout(timer)
    stop()
  }
}
