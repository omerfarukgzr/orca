import { describe, expect, it, vi } from 'vitest'

vi.mock('@/store/index', () => ({ useAppStore: () => false }))
vi.mock('../handoff-links/use-handoff-links', () => ({
  useHandoffLinks: () => ({})
}))
vi.mock('../features', () => ({ isCustomFeatureEnabled: () => true }))
vi.mock('../project-view/project-view-model', () => ({
  isProjectViewEnabled: () => true
}))

import type { TabBarItem } from '@/components/tab-bar/model/tab-bar-item-model'
import { arrangeHandoffs } from './handoff-strip-items'

const term = (id: string): TabBarItem =>
  ({
    id,
    unifiedTabId: `u-${id}`,
    type: 'terminal',
    data: { id, title: id }
  }) as unknown as TabBarItem

const ids = (items: TabBarItem[]): string[] => items.map((i) => i.id)

describe('arrangeHandoffs', () => {
  const items = [term('a'), term('f7'), term('b'), term('f8'), term('g')]
  // f7, f8 opened by a; g opened by f8 (a grandchild).
  const links = { f7: 'a', f8: 'a', g: 'f8' }

  it('folds every handoff, grandchildren included, into the opener capsule', () => {
    const { items: strip, roles } = arrangeHandoffs(items, links, () => false)
    expect(ids(strip)).toEqual(['a', 'b'])
    expect(roles.get('a')?.role).toBe('opener')
    expect(roles.get('a')?.capsule.members.map((m) => m.id)).toEqual(['f7', 'f8', 'g'])
    expect(roles.has('b')).toBe(false)
  })

  it('marks the open handoff inside its opener capsule instead of giving it a tab', () => {
    const { items: strip, roles } = arrangeHandoffs(items, links, (i) => i.id === 'g')
    expect(ids(strip)).toEqual(['a', 'b'])
    expect(roles.get('a')?.activeId).toBe('g')
    expect(roles.has('g')).toBe(false)
  })

  it('leaves a handoff whose opener is not on the strip as a plain tab', () => {
    const { items: strip, roles } = arrangeHandoffs([term('x')], { x: 'gone' }, () => false)
    expect(ids(strip)).toEqual(['x'])
    expect(roles.size).toBe(0)
  })

  it('loses no tab of a link cycle', () => {
    const { items: strip, roles } = arrangeHandoffs(
      [term('p'), term('q')],
      { p: 'q', q: 'p' },
      () => false
    )
    expect(ids(strip)).toEqual(['p'])
    expect(roles.get('p')?.capsule.members.map((m) => m.id)).toEqual(['q'])
  })
})
