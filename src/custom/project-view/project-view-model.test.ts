import { describe, expect, it } from 'vitest'
import type { Tab } from '../../shared/workspace-layout/tab-groups/tab-types'
import { projectViewToggleUpdates, resolveSwapTarget } from './project-view-model'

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

describe('projectViewToggleUpdates', () => {
  it('turns openLinksInApp on with the view and gives back the user’s own value when it is off', () => {
    const user = { openLinksInApp: false }
    const on = projectViewToggleUpdates(user)
    expect(on.openLinksInApp).toBe(true)
    const off = projectViewToggleUpdates({ ...user, ...on })
    expect(off).toMatchObject({ customProjectView: false, openLinksInApp: false })
  })
})
