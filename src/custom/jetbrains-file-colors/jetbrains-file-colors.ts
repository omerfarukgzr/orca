// JetBrains file status colors for every place Orca colors a path by its git status (file tree, editor tabs,
// source control lists). Hooked into STATUS_COLORS in lib/source-control/paths/git-path-decoration.ts.
// untracked → IntelliJ's "unknown" (unversioned) red-brown; the values live in the CSS file next to this one.
// The "jetbrains-file-colors" switch (Kişisel) toggles a class on the root: off, the --jb-file-* tokens are
// undefined and every color falls back to Orca's own --git-decoration-* value, at once.
import type { GitFileStatus } from '../../shared/git/status/git-status-types'
import { isCustomFeatureEnabled } from '../features'
import './jetbrains-file-colors.css'

export const JETBRAINS_ROOT_CLASS = 'jb-file-colors'

const jb = (token: string, orca: string): string =>
  `var(--jb-file-${token}, var(--git-decoration-${orca}))`

export const JETBRAINS_STATUS_COLORS: Record<GitFileStatus, string> = {
  modified: jb('modified', 'modified'),
  added: jb('added', 'added'),
  deleted: jb('deleted', 'deleted'),
  renamed: jb('renamed', 'renamed'),
  untracked: jb('unknown', 'untracked'),
  copied: jb('copied', 'copied')
}

export function applyJetbrainsFileColors(
  settings: object | null | undefined,
  root?: Element
): void {
  const el = root ?? globalThis.document?.documentElement
  el?.classList.toggle(
    JETBRAINS_ROOT_CLASS,
    isCustomFeatureEnabled('jetbrains-file-colors', settings)
  )
}

// The store is loaded lazily: this module is imported by a leaf of the store's own import graph.
if (typeof document !== 'undefined' && import.meta.env?.MODE !== 'test') {
  void import('@/store/index')
    .then(({ useAppStore }) => {
      let last: unknown
      const sync = (settings: unknown): void => {
        if (settings === last) {
          return
        }
        last = settings
        applyJetbrainsFileColors(settings as object | null | undefined)
      }
      sync(useAppStore.getState().settings)
      useAppStore.subscribe((state) => sync(state.settings))
    })
    .catch(() => {})
}
