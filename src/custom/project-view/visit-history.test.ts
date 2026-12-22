import { describe, expect, it } from 'vitest'
import type { Tab, TabGroup } from '../../shared/workspace-layout/tab-groups/tab-types'
import { closeSuccessor } from './close-successor'
import { VisitHistory } from './visit-history'

const at = (tabId: string, worktreeId = 'main') => ({ worktreeId, tabId })
const all = (): boolean => true

describe('VisitHistory', () => {
  it('steps back and forward over visited tabs, across worktrees', () => {
    const history = new VisitHistory()
    history.visit(at('a'))
    history.visit(at('b', 'side'))
    history.visit(at('c'))
    expect(history.step('back', all)).toEqual(at('b', 'side'))
    // The shown tab reports itself as a visit; that must not cut the forward line.
    history.visit(at('b', 'side'))
    expect(history.step('forward', all)).toEqual(at('c'))
    expect(history.step('forward', all)).toBeNull()
  })

  it('skips closed tabs and never lands on the tab already shown', () => {
    const history = new VisitHistory()
    for (const id of ['x', 'a', 'b', 'a']) {
      history.visit(at(id))
    }
    expect(history.step('back', (visit) => visit.tabId !== 'b')).toEqual(at('x'))
  })

  it('stays put when nothing is left to go back to', () => {
    const history = new VisitHistory()
    history.visit(at('a'))
    history.visit(at('b'))
    expect(history.step('back', () => false)).toBeNull()
    expect(history.step('back', all)).toEqual(at('a'))
  })
})

const tab = (
  id: string,
  contentType: Tab['contentType'],
  worktreeId = 'main',
  lastFocusedAt = 0
): Tab => ({
  id,
  entityId: id,
  groupId: 'g',
  worktreeId,
  contentType,
  label: id,
  customLabel: null,
  color: null,
  sortOrder: 0,
  createdAt: 0,
  lastFocusedAt
})

describe('closeSuccessor', () => {
  const none = { pages: [], terminals: [] }
  const group = (tabOrder: string[], recentTabIds: string[]): TabGroup => ({
    id: 'g',
    worktreeId: 'main',
    activeTabId: null,
    tabOrder,
    recentTabIds
  })

  it('keeps a closed page on pages although a terminal was seen last', () => {
    const closed = tab('p1', 'browser')
    const tabs = [closed, tab('p2', 'browser'), tab('t', 'terminal', 'main', 9)]
    expect(
      closeSuccessor({
        closed,
        group: group(['p1', 'p2', 't'], ['p2', 't', 'p1']),
        worktreeIds: ['main'],
        tabsByWorktree: { main: tabs },
        recent: none
      })
    ).toEqual(at('p2'))
  })

  it('goes to the other layer only when the project has none left in this one', () => {
    const closed = tab('p1', 'browser')
    const main = [closed, tab('t', 'terminal')]
    const base = { closed, group: undefined, worktreeIds: ['main', 'side'], recent: none }
    expect(
      closeSuccessor({
        ...base,
        tabsByWorktree: { main, side: [tab('p3', 'browser', 'side')] }
      })
    ).toEqual(at('p3', 'side'))
    expect(closeSuccessor({ ...base, tabsByWorktree: { main } })).toEqual(at('t'))
  })

  it('an emptied worktree hands over to the last visited terminal of the project', () => {
    const closed = tab('s', 'terminal', 'side')
    expect(
      closeSuccessor({
        closed,
        group: undefined,
        worktreeIds: ['main', 'side'],
        tabsByWorktree: { main: [tab('a', 'terminal', 'main', 9), tab('b', 'terminal')] },
        recent: { pages: [], terminals: ['a', 'b', 's'] }
      })
    ).toEqual(at('b'))
  })

  it('finds nothing in an empty project', () => {
    const closed = tab('s', 'terminal')
    expect(
      closeSuccessor({
        closed,
        group: undefined,
        worktreeIds: ['main'],
        tabsByWorktree: { main: [closed] },
        recent: none
      })
    ).toBeNull()
  })
})
