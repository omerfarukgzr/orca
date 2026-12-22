import { describe, expect, it } from 'vitest'
import type { AppState } from '@/store/types'
import type { Tab } from '../../shared/workspace-layout/tab-groups/tab-types'
import { projectWorktreeIds } from './project-groups'
import { handoffTree } from './project-view-model'

const tab = (id: string, worktreeId: string): Tab => ({
  id,
  entityId: id,
  groupId: 'g',
  worktreeId,
  contentType: 'terminal',
  label: id,
  customLabel: null,
  color: null,
  sortOrder: 0,
  createdAt: 0,
  lastFocusedAt: 0
})

const MAIN = 'r::/repo'
const SCRATCH = 'r::/repo/.claude/worktrees/hd-1'

const state = {
  worktreesByRepo: {
    r: [{ id: MAIN, isMainWorktree: true, isArchived: false, isPinned: false }]
  },
  unifiedTabsByWorktree: {
    [MAIN]: [tab('opener', MAIN)],
    [SCRATCH]: [tab('handoff', SCRATCH)],
    'other::/x': [tab('x', 'other::/x')]
  }
} as unknown as Pick<AppState, 'worktreesByRepo' | 'unifiedTabsByWorktree'>

describe('projectWorktreeIds', () => {
  it('lists a worktree Orca hides once a tab is open in it, after the listed ones', () => {
    expect(projectWorktreeIds(state, 'r')).toEqual([MAIN, SCRATCH])
  })

  it('keeps a worktree pinned in Orca in the project’s one list', () => {
    const rows = [
      { id: 'r::/pinned', isMainWorktree: false, isArchived: false, isPinned: true },
      { id: 'r::/side', isMainWorktree: false, isArchived: false, isPinned: false },
      ...state.worktreesByRepo.r
    ]
    expect(
      projectWorktreeIds({ ...state, worktreesByRepo: { r: rows } } as typeof state, 'r')
    ).toEqual([MAIN, 'r::/pinned', 'r::/side', SCRATCH])
  })

  it('leaves out a hidden worktree with no tabs and an archived one', () => {
    const empty = {
      worktreesByRepo: {
        r: [
          {
            id: MAIN,
            isMainWorktree: true,
            isArchived: false,
            isPinned: false
          },
          {
            id: SCRATCH,
            isMainWorktree: false,
            isArchived: true,
            isPinned: false
          }
        ]
      },
      unifiedTabsByWorktree: {
        [MAIN]: [],
        [SCRATCH]: [tab('h', SCRATCH)],
        'r::/y': []
      }
    } as unknown as Pick<AppState, 'worktreesByRepo' | 'unifiedTabsByWorktree'>
    expect(projectWorktreeIds(empty, 'r')).toEqual([MAIN])
  })
})

describe('handoffTree across worktrees', () => {
  it('puts a handoff opened in another worktree under its opener', () => {
    const rows = handoffTree([tab('opener', MAIN), tab('handoff', SCRATCH)], {
      handoff: 'opener'
    })
    expect(rows.map((r) => [r.tab.id, r.depth])).toEqual([
      ['opener', 0],
      ['handoff', 1]
    ])
  })
})
