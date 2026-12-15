import { describe, expect, it, vi } from 'vitest'

vi.mock('@/store/index', () => ({ useAppStore: { getState: () => ({}), subscribe: () => {} } }))

const { agentWorktreeVisibilityUpdates } = await import('./agent-worktree-visibility')

const on = { customProjectView: true, customFeatures: { enabled: { 'project-view': true } } }
const off = { customProjectView: false, customFeatures: { enabled: { 'project-view': true } } }
const defaults = (claude?: 'show' | 'hide') => ({
  external: 'hide',
  sourcePreferences: { custom: { x: 'show' }, builtIn: claude ? { claude } : {} }
})

describe('agentWorktreeVisibilityUpdates', () => {
  it('turns Claude worktrees on in every project while the view is on, keeping other choices', () => {
    expect(
      agentWorktreeVisibilityUpdates({ ...on, worktreeVisibilityDefaults: defaults() })
    ).toEqual({
      customProjectViewSavedClaudeWorktrees: 'unset',
      worktreeVisibilityDefaults: {
        external: 'hide',
        sourcePreferences: { custom: { x: 'show' }, builtIn: { claude: 'show' } }
      }
    })
  })

  it('writes nothing once it is on', () => {
    expect(
      agentWorktreeVisibilityUpdates({
        ...on,
        customProjectViewSavedClaudeWorktrees: 'hide',
        worktreeVisibilityDefaults: defaults('show')
      })
    ).toBeNull()
  })

  it('gives the old default back when the view turns off', () => {
    expect(
      agentWorktreeVisibilityUpdates({
        ...off,
        customProjectViewSavedClaudeWorktrees: 'hide',
        worktreeVisibilityDefaults: defaults('show')
      })
    ).toEqual({
      customProjectViewSavedClaudeWorktrees: null,
      worktreeVisibilityDefaults: {
        external: 'hide',
        sourcePreferences: { custom: { x: 'show' }, builtIn: { claude: 'hide' } }
      }
    })
  })

  it('leaves Orca alone when the view was never on', () => {
    expect(
      agentWorktreeVisibilityUpdates({ ...off, worktreeVisibilityDefaults: defaults() })
    ).toBeNull()
  })
})
