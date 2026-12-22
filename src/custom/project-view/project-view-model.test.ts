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

describe('projectViewToggleUpdates', () => {
  it('turns openLinksInApp on with the view and gives back the user’s own value when it is off', () => {
    const user = { openLinksInApp: false }
    const on = projectViewToggleUpdates(user)
    expect(on.openLinksInApp).toBe(true)
    const off = projectViewToggleUpdates({ ...user, ...on })
    expect(off).toMatchObject({ customProjectView: false, openLinksInApp: false })
  })
})
