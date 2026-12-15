import { useAppStore } from '@/store/index'
import type { GlobalSettings } from '../../shared/settings/global-settings-types'
import { isProjectViewEnabled } from './project-view-model'

/** What Orca's own "Claude worktrees" default held before the project view turned it on. */
const SAVED_SETTING = 'customProjectViewSavedClaudeWorktrees'
const UNSET = 'unset'

type Defaults = NonNullable<GlobalSettings['worktreeVisibilityDefaults']>
type Choice = 'show' | 'hide' | typeof UNSET

function claudeDefault(defaults: Defaults | undefined): Choice {
  const value = defaults?.sourcePreferences?.builtIn?.claude
  return value === 'show' || value === 'hide' ? value : UNSET
}

function withClaude(defaults: Defaults | undefined, choice: Choice): Defaults {
  const builtIn = { ...defaults?.sourcePreferences?.builtIn }
  if (choice === UNSET) {
    delete builtIn.claude
  } else {
    builtIn.claude = choice
  }
  return {
    ...defaults,
    external: defaults?.external ?? 'hide',
    sourcePreferences: { ...defaults?.sourcePreferences, builtIn }
  }
}

/** The project view lists every tab opened in a project, and handoffs run in `.claude/worktrees/*`, which
 * Orca hides by default and whose tabs it drops on restart. While the view is on, Orca's own default for
 * that source is "show" in every project (a project's own choice still wins); off gives the old default
 * back. Null when nothing needs writing. */
export function agentWorktreeVisibilityUpdates(settings: object): Record<string, unknown> | null {
  const defaults = Reflect.get(settings, 'worktreeVisibilityDefaults') as Defaults | undefined
  const saved = Reflect.get(settings, SAVED_SETTING) as Choice | null | undefined
  const current = claudeDefault(defaults)
  if (isProjectViewEnabled(settings)) {
    if (current === 'show') {
      return saved ? null : { [SAVED_SETTING]: 'show' }
    }
    return {
      [SAVED_SETTING]: saved ?? current,
      worktreeVisibilityDefaults: withClaude(defaults, 'show')
    }
  }
  if (!saved) {
    return null
  }
  return {
    [SAVED_SETTING]: null,
    ...(saved === current ? {} : { worktreeVisibilityDefaults: withClaude(defaults, saved) })
  }
}

let installed = false

export function installAgentWorktreeVisibility(): void {
  if (installed || typeof window === 'undefined') {
    return
  }
  installed = true
  let writing = false
  const sync = (settings: GlobalSettings | null): void => {
    if (!settings || writing) {
      return
    }
    const updates = agentWorktreeVisibilityUpdates(settings)
    if (!updates) {
      return
    }
    writing = true
    void useAppStore
      .getState()
      .updateSettings(updates as Partial<GlobalSettings>)
      .catch((error: unknown) =>
        console.warn('[project-view] worktree visibility not saved:', error)
      )
      .finally(() => {
        writing = false
      })
  }
  sync(useAppStore.getState().settings)
  useAppStore.subscribe((state, prev) => {
    if (state.settings !== prev.settings) {
      sync(state.settings)
    }
  })
}
