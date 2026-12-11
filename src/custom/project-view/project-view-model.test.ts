import { describe, expect, it } from 'vitest'
import type { Tab } from '../../shared/workspace-layout/tab-groups/tab-types'
import {
  buildProjectEntries,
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
  const tabs = [tab('t1', 'terminal', 5), tab('t2', 'terminal', 9), tab('b', 'browser', 1)]

  it('goes from a terminal to the browser and back to the last-focused terminal', () => {
    expect(resolveSwapTarget({ tabs, frontIsBrowser: false })).toEqual({
      kind: 'activate',
      tabId: 'b'
    })
    expect(resolveSwapTarget({ tabs, frontIsBrowser: true })).toEqual({
      kind: 'activate',
      tabId: 't2'
    })
  })

  it('asks for a browser when the project has none', () => {
    expect(resolveSwapTarget({ tabs: [tab('t1', 'terminal', 1)], frontIsBrowser: false })).toEqual({
      kind: 'create-browser'
    })
  })
})

describe('buildProjectEntries', () => {
  it('binds the project to its main worktree and lists the others under it', () => {
    const [entry] = buildProjectEntries([{ id: 'r', displayName: 'Repo' }], {
      r: [
        { id: 'side', repoId: 'r', displayName: 'feat', isMainWorktree: false },
        { id: 'main', repoId: 'r', displayName: 'main', isMainWorktree: true }
      ]
    })
    expect(entry.mainWorktreeId).toBe('main')
    expect(entry.sideWorktrees).toEqual([{ id: 'side', name: 'feat' }])
  })
})

describe('projectViewToggleUpdates', () => {
  it('turns openLinksInApp on with the view and gives back the user’s own value when it is off', () => {
    const user = { openLinksInApp: false }
    const on = projectViewToggleUpdates(user)
    expect(on.openLinksInApp).toBe(true)
    const off = projectViewToggleUpdates({ ...user, ...on })
    expect(off).toMatchObject({ customProjectView: false, openLinksInApp: false })
  })
})
