// One change to the tab groups. A paired Mac sends the same change its owner would make.
// Safe for main, preload and renderer.
import type { Bundle } from '../host-menu/types'

export type BundleEdit =
  /** `tab` is an entity id. A bundle nobody has yet starts with this tab; null takes the tab out. */
  | { do: 'join'; tab: string; bundle: Bundle | null }
  | { do: 'change'; bundle: string; name?: string; color?: string }
  | { do: 'dissolve'; bundle: string }

/** The bundle a tab stands in once the edit is made. */
export function bundleAfter(
  edit: BundleEdit,
  tab: string,
  bundle: Bundle | undefined
): Bundle | undefined {
  if (edit.do === 'join') {
    return edit.tab === tab ? (edit.bundle ?? undefined) : bundle
  }
  if (bundle?.id !== edit.bundle) {
    return bundle
  }
  return edit.do === 'dissolve'
    ? undefined
    : { ...bundle, name: edit.name ?? bundle.name, color: edit.color ?? bundle.color }
}
