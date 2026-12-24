import { expect, it, vi } from 'vitest'

vi.mock('@/store/index', () => ({
  useAppStore: { getState: () => ({ settings: null }), subscribe: vi.fn() }
}))

const { orcaIconBackUpdates } = await import('./orca-menu-bar-icon-back')

it('gives Orca its icon back once, and leaves the user’s own choice alone', () => {
  const ran = { customMenuBar: true, showMenuBarIcon: false }
  const updates = orcaIconBackUpdates(ran)
  expect(updates).toEqual({ customMenuBar: false, showMenuBarIcon: true })
  expect(orcaIconBackUpdates({ ...ran, ...updates, showMenuBarIcon: false })).toBeNull()
  expect(orcaIconBackUpdates({ showMenuBarIcon: false })).toBeNull()
})
