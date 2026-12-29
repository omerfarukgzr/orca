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
import { bundleAfter, type BundleEdit } from './bundle-edit'
import { applyBundleEdit, findTab } from './bundle-order'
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

export function bundleOfTab(tab: Tab | undefined): Bundle | undefined {
  if (!tab || tab.isPinned) {
    return undefined
  }
  return pairedTarget(tab.worktreeId)
    ? pairedBundle(publishedRows(), usePendingEdits.getState().edits, tab.entityId)
    : bundleOf(useBundleStore.getState(), tab.entityId)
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
  const sent = edit.do === 'join' ? { ...edit, tab: toHostSessionTabId(edit.tab) } : edit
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

/** Puts a tab in a bundle, or takes it out with null. */
export function moveToBundle(tabId: string, bundle: Bundle | null): void {
  const tab = findTab(tabId)
  if (!tab || !canBundle(tab)) {
    return
  }
  // Here even a tab that stays in its bundle may have been dropped where the order needs lining up.
  if (pairedTarget(tab.worktreeId) && bundleOfTab(tab)?.id === bundle?.id) {
    return
  }
  editBundles(tab.worktreeId, { do: 'join', tab: tab.entityId, bundle })
}

/** A tab sent to another workspace leaves its bundle behind; the strip it is drawn in may not have it yet. */
export function leaveBundle(tab: Tab): void {
  if (!bundleOfTab(tab)) {
    return
  }
  if (pairedTarget(tab.worktreeId)) {
    editBundles(tab.worktreeId, { do: 'join', tab: tab.entityId, bundle: null })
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
