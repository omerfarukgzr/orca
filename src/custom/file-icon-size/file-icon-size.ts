// Larger icon theme icons in the file tree. Orca draws every tree icon at size-3 (12px); colored icon
// themes such as Material read too small at that size. The "file-icon-size" switch (Kişisel) puts a class
// and a size variable on the root; the CSS next to this file applies them only to plugin icons.
import { getCustomFeatureNumber, isCustomFeatureEnabled } from '../features'
import './file-icon-size.css'

export const FILE_ICON_SIZE_ROOT_CLASS = 'custom-file-icon-size'
const SIZE_VARIABLE = '--custom-file-icon-size'

export function applyFileIconSize(settings: object | null | undefined, root?: HTMLElement): void {
  const el = root ?? globalThis.document?.documentElement
  if (!el) {
    return
  }
  const enabled = isCustomFeatureEnabled('file-icon-size', settings)
  el.classList.toggle(FILE_ICON_SIZE_ROOT_CLASS, enabled)
  if (enabled) {
    el.style.setProperty(
      SIZE_VARIABLE,
      `${getCustomFeatureNumber('file-icon-size', 'px', settings)}px`
    )
  } else {
    el.style.removeProperty(SIZE_VARIABLE)
  }
}

// The store is loaded lazily, as in jetbrains-file-colors.
if (typeof document !== 'undefined' && import.meta.env?.MODE !== 'test') {
  void import('@/store/index')
    .then(({ useAppStore }) => {
      let last: unknown
      const sync = (settings: unknown): void => {
        if (settings === last) {
          return
        }
        last = settings
        applyFileIconSize(settings as object | null | undefined)
      }
      sync(useAppStore.getState().settings)
      useAppStore.subscribe((state) => sync(state.settings))
    })
    .catch(() => {})
}
