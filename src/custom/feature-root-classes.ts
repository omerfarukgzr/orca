// Features that are pure CSS: each switch (Kişisel) puts `custom-feature-<id>` on the root, and the
// feature's CSS applies only under that class, so off means Orca's own look.
import { isCustomFeatureEnabled, type CustomFeatureId } from './features'
import './terminal-look/terminal-underline.css'
import './tab-create-menu/tab-create-menu.css'

export const CSS_FEATURES = [
  'terminal-look',
  'tab-create-menu'
] as const satisfies readonly CustomFeatureId[]

export const featureRootClass = (id: CustomFeatureId): string => `custom-feature-${id}`

export function applyFeatureRootClasses(
  settings: object | null | undefined,
  root?: HTMLElement
): void {
  const el = root ?? globalThis.document?.documentElement
  for (const id of CSS_FEATURES) {
    el?.classList.toggle(featureRootClass(id), isCustomFeatureEnabled(id, settings))
  }
}

// The store is loaded lazily, as in file-icon-size.
if (typeof document !== 'undefined' && import.meta.env?.MODE !== 'test') {
  void import('@/store/index')
    .then(({ useAppStore }) => {
      let last: unknown
      const sync = (settings: unknown): void => {
        if (settings !== last) {
          last = settings
          applyFeatureRootClasses(settings as object | null | undefined)
        }
      }
      sync(useAppStore.getState().settings)
      useAppStore.subscribe((state) => sync(state.settings))
    })
    .catch(() => undefined)
}
