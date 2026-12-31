import { describe, expect, it } from 'vitest'
import type { Tab } from '../../shared/workspace-layout/tab-groups/tab-types'
import {
  pagesInFront,
  projectViewLinkUpdates,
  projectViewToggleUpdates,
  resolveSwapTarget
} from './project-view-model'

const tab = (id: string, contentType: Tab['contentType'], lastFocusedAt: number): Tab => ({
  id,
  entityId: id,
  groupId: 'g',
  worktreeId: 'w',
  contentType,
  label: id,
  customLabel: null,
  color: null,
  sortOrder: 0,
  createdAt: 0,
  lastFocusedAt
})

describe('resolveSwapTarget', () => {
  const at = (item: Tab) => ({ worktreeId: 'w', tab: item })
  const open = [tab('t1', 'terminal', 5), tab('t2', 'terminal', 9), tab('b', 'browser', 1)].map(at)
  const recent = { pages: [], terminals: [] }

  it('goes from a terminal to the browser and back to the last-focused terminal', () => {
    expect(resolveSwapTarget({ open, recent, frontIsBrowser: false })).toEqual({
      kind: 'activate',
      worktreeId: 'w',
      tabId: 'b'
    })
    expect(resolveSwapTarget({ open, recent, frontIsBrowser: true })).toEqual({
      kind: 'activate',
      worktreeId: 'w',
      tabId: 't2'
    })
  })

  it('asks for a browser when the project has none', () => {
    expect(
      resolveSwapTarget({ open: [at(tab('t1', 'terminal', 1))], recent, frontIsBrowser: false })
    ).toEqual({ kind: 'create-browser' })
  })
})

describe('pagesInFront', () => {
  const state = {
    activeWorktreeId: 'w',
    activeTabType: 'browser',
    unifiedTabsByWorktree: { w: [tab('b', 'browser', 1)], w2: [tab('t', 'terminal', 1)] }
  }

  it('lights the pages only in the active project, with a page on screen', () => {
    expect(pagesInFront(state, ['w', 'w2'])).toBe(true)
    expect(pagesInFront({ ...state, activeTabType: 'terminal' }, ['w', 'w2'])).toBe(false)
    expect(pagesInFront(state, ['w2'])).toBe(false)
  })

  it('keeps one tone in a project that has only pages', () => {
    expect(pagesInFront(state, ['w'])).toBe(false)
  })
})

describe('projectViewToggleUpdates', () => {
  it('stands Orca’s thread list aside for the view and gives it back, also in safe mode', () => {
    const newProfile = { experimentalUnifiedSidebar: true }
    const on = { ...newProfile, ...projectViewToggleUpdates(newProfile) }
    expect(on.experimentalUnifiedSidebar).toBe(false)
    expect({ ...on, ...projectViewToggleUpdates(on) }.experimentalUnifiedSidebar).toBe(true)
    expect({ ...on, ...projectViewLinkUpdates(on, false) }.experimentalUnifiedSidebar).toBe(true)
    expect(projectViewToggleUpdates({})).not.toHaveProperty('experimentalUnifiedSidebar')
  })

  it('turns openLinksInApp on with the view and gives back the user’s own value when it is off', () => {
    const user = { openLinksInApp: false }
    const on = projectViewToggleUpdates(user)
    expect(on.openLinksInApp).toBe(true)
    const off = projectViewToggleUpdates({ ...user, ...on })
    expect(off).toMatchObject({ customProjectView: false, openLinksInApp: false })
  })
})
