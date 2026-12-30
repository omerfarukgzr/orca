// One change to the tab groups. A paired Mac sends the same change its owner would make.
// Safe for main, preload and renderer.
import type { Bundle } from '../host-menu/types'

/** Beside which tab, by its entity id. */
export type BundlePlace = { tab: string; side: 'left' | 'right' }

export type BundleEdit =
  /** `tabs` are entity ids. A bundle nobody has yet starts with them; null takes them out. The place goes
   *  with it, so the order is written once. */
  | { do: 'join'; tabs: string[]; bundle: Bundle | null; place?: BundlePlace }
  | { do: 'change'; bundle: string; name?: string; color?: string }
  | { do: 'dissolve'; bundle: string }

/** The bundle a tab stands in once the edit is made. */
export function bundleAfter(
  edit: BundleEdit,
  tab: string,
  bundle: Bundle | undefined
): Bundle | undefined {
  if (edit.do === 'join') {
    return edit.tabs.includes(tab) ? (edit.bundle ?? undefined) : bundle
  }
  if (bundle?.id !== edit.bundle) {
    return bundle
  }
  return edit.do === 'dissolve'
    ? undefined
    : { ...bundle, name: edit.name ?? bundle.name, color: edit.color ?? bundle.color }
}
