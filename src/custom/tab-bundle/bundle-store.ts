// Named, colored groups of tabs in one strip. "Bundle" in code: Orca's own "tab group" is a split pane.
import { create } from 'zustand'
import { useShallow } from 'zustand/react/shallow'
import type { Bundle } from '../host-menu/types'

export type { Bundle }

type Saved = {
  bundles: Record<string, Omit<Bundle, 'id'>>
  /** Tab entity id → its bundle. */
  members: Record<string, string>
  closed: Record<string, true>
}

const KEY = 'orca-custom-tab-bundles'
const EMPTY: Saved = { bundles: {}, members: {}, closed: {} }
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

export const useBundleStore = create<Saved & { renaming: string | null }>(() => ({
  ...read(),
  renaming: null
}))

export const useSavedBundles = (): Saved =>
  useBundleStore(useShallow(({ bundles, members, closed }) => ({ bundles, members, closed })))

globalThis.window?.addEventListener('storage', (event) => {
  if (event.key === KEY) {
    useBundleStore.setState(read())
  }
})

function save(change: Partial<Saved>): void {
  useBundleStore.setState(change)
  const { bundles, members, closed } = useBundleStore.getState()
  globalThis.localStorage?.setItem(KEY, JSON.stringify({ bundles, members, closed }))
}

const without = <T>(record: Record<string, T>, key: string): Record<string, T> =>
  Object.fromEntries(Object.entries(record).filter(([id]) => id !== key))

export function bundleOf(saved: Saved, entityId: string): Bundle | undefined {
  const id = saved.members[entityId]
  const bundle = id ? saved.bundles[id] : undefined
  return id && bundle ? { id, ...bundle } : undefined
}

/** Puts the tab in a bundle, or takes it out with null; a bundle goes with its last tab. */
export function setTabBundle(entityId: string, bundleId: string | null): void {
  const { bundles, members } = useBundleStore.getState()
  const from = members[entityId]
  if ((from ?? null) === bundleId) {
    return
  }
  const rest = without(members, entityId)
  const next = bundleId ? { ...rest, [entityId]: bundleId } : rest
  const emptied = from && !Object.values(next).includes(from)
  save({ members: next, bundles: emptied ? without(bundles, from) : bundles })
}

/** A new bundle with this tab, in a color its strip does not have yet; its label opens for naming. */
export function startBundle(entityId: string, beside: Iterable<Bundle>): string {
  const { bundles } = useBundleStore.getState()
  const used = new Set([...beside].map((bundle) => bundle.color))
  const id = crypto.randomUUID()
  const color = COLORS.find((candidate) => !used.has(candidate)) ?? COLORS[0]
  save({ bundles: { ...bundles, [id]: { name: 'Yeni grup', color } } })
  setTabBundle(entityId, id)
  useBundleStore.setState({ renaming: id })
  return id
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
export function toggleBundle(id: string): void {
  const { closed } = useBundleStore.getState()
  save({ closed: closed[id] ? without(closed, id) : { ...closed, [id]: true } })
}
