// Named, colored groups of tabs in one strip. "Bundle" in code: Orca's own "tab group" is a split pane.
import { create } from 'zustand'
import { useShallow } from 'zustand/react/shallow'
import type { Tab } from '../../shared/workspace-layout/tab-groups/tab-types'
import type { Bundle } from '../host-menu/types'

export type { Bundle }

type Saved = {
  bundles: Record<string, Omit<Bundle, 'id'>>
  /** Tab entity id → its bundle. */
  members: Record<string, string>
  /** Closed in the strip. */
  closed: Record<string, true>
  /** Closed in the sidebar; each place opens and closes on its own. */
  sidebarClosed: Record<string, true>
}

const KEY = 'orca-custom-tab-bundles'
const EMPTY: Saved = { bundles: {}, members: {}, closed: {}, sidebarClosed: {} }
/** Orca's tab colors, in the order new bundles take them. */
const COLORS = ['#a855f7', '#f97316', '#3b82f6', '#22c55e', '#ec4899', '#eab308', '#14b8a6']
export const PLAIN_COLOR = '#9ca3af'

function read(): Saved {
  try {
    return { ...EMPTY, ...JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '{}') }
  } catch {
    return EMPTY
  }
}

/** Where a bundle is drawn; its name is typed in the one it was asked from. One with pages and terminals stands
 *  in both parts of the sidebar. */
export type BundleSurface = 'strip' | 'sidebar' | 'sidebar-pages'

export const sidebarSurface = (tab: Pick<Tab, 'contentType'>): BundleSurface =>
  tab.contentType === 'browser' ? 'sidebar-pages' : 'sidebar'
type Renaming = { renaming: { id: string; at: BundleSurface } | null }

export const useBundleStore = create<Saved & Renaming>(() => ({
  ...read(),
  renaming: null
}))

export const isRenaming = ({ renaming }: Renaming, id: string, at: BundleSurface): boolean =>
  renaming?.id === id && renaming.at === at

export const useSavedBundles = (): Saved =>
  useBundleStore(
    useShallow(({ bundles, members, closed, sidebarClosed }) => ({
      bundles,
      members,
      closed,
      sidebarClosed
    }))
  )

globalThis.window?.addEventListener('storage', (event) => {
  if (event.key === KEY) {
    useBundleStore.setState(read())
  }
})

function save(change: Partial<Saved>): void {
  useBundleStore.setState(change)
  const { bundles, members, closed, sidebarClosed } = useBundleStore.getState()
  globalThis.localStorage?.setItem(KEY, JSON.stringify({ bundles, members, closed, sidebarClosed }))
}

const without = <T>(record: Record<string, T>, key: string): Record<string, T> =>
  Object.fromEntries(Object.entries(record).filter(([id]) => id !== key))

export function bundleOf(saved: Saved, entityId: string): Bundle | undefined {
  const id = saved.members[entityId]
  const bundle = id ? saved.bundles[id] : undefined
  return id && bundle ? { id, ...bundle } : undefined
}

/** Puts the tab in a bundle, starting the bundle if it is new, or takes the tab out with null; a bundle
 *  goes with its last tab. */
export function setTabBundle(entityId: string, bundle: Bundle | null): void {
  const { bundles, members } = useBundleStore.getState()
  const from = members[entityId]
  if (from === bundle?.id) {
    return
  }
  const rest = without(members, entityId)
  const next = bundle ? { ...rest, [entityId]: bundle.id } : rest
  const emptied = from && !Object.values(next).includes(from)
  const kept = emptied ? without(bundles, from) : bundles
  const isNew = bundle && !kept[bundle.id]
  save({
    members: next,
    bundles: isNew ? { ...kept, [bundle.id]: { name: bundle.name, color: bundle.color } } : kept
  })
}

/** A bundle to start, in a color its strip does not have yet. */
export function newBundle(beside: Iterable<Bundle>): Bundle {
  const used = new Set([...beside].map((bundle) => bundle.color))
  const color = COLORS.find((candidate) => !used.has(candidate)) ?? COLORS[0]
  return { id: crypto.randomUUID(), name: 'Yeni grup', color }
}

export function changeBundle(id: string, change: Partial<Omit<Bundle, 'id'>>): void {
  const { bundles } = useBundleStore.getState()
  const bundle = bundles[id]
  if (bundle) {
    save({ bundles: { ...bundles, [id]: { ...bundle, ...change } } })
  }
}

export function dissolveBundle(id: string): void {
  const { bundles, members } = useBundleStore.getState()
  save({
    bundles: without(bundles, id),
    members: Object.fromEntries(Object.entries(members).filter(([, bundle]) => bundle !== id))
  })
}

/** Kept on each Mac: closing a bundle here leaves it open on the other one. */
export function toggleBundle(id: string, where: 'closed' | 'sidebarClosed'): void {
  const ids = useBundleStore.getState()[where]
  save({ [where]: ids[id] ? without(ids, id) : { ...ids, [id]: true } })
}
