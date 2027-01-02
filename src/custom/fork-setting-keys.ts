import { noReservedDeep } from '../shared/validation/settings-object-guards'

/** Settings only the fork has. Orca refuses a write holding a key it does not know, so a new one goes here. */
const FORK_SETTING_KEYS: ReadonlySet<string> = new Set([
  'customFeatures',
  'customMenuBar',
  'customProjectRowTextPx',
  'customProjectView',
  'customProjectViewSavedClaudeWorktrees',
  'customProjectViewSavedOpenLinksInApp',
  'customProjectViewSavedUnifiedSidebar',
  'customRailOrder',
  'customRailSettingsShortcuts'
])

/** Splits a settings write: `fork` skips Orca's check, `orca` still goes through it. */
export function splitForkSettings<T extends object>(
  updates: T
): { fork: Partial<T>; orca: Partial<T> } {
  const fork: Partial<T> = {}
  const orca: Partial<T> = {}
  for (const [key, value] of Object.entries(updates)) {
    const ours = FORK_SETTING_KEYS.has(key) && noReservedDeep(value)
    Object.defineProperty(ours ? fork : orca, key, {
      value,
      configurable: true,
      enumerable: true,
      writable: true
    })
  }
  return { fork, orca }
}
