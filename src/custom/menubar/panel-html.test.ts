import { describe, expect, it } from 'vitest'
import { parsePanelAction } from './panel-html'

describe('parsePanelAction', () => {
  it('accepts only the panel verbs with their exact arguments', () => {
    expect(parsePanelAction('orca-menubar://voice/true')).toEqual({ kind: 'voice', on: true })
    expect(parsePanelAction('orca-menubar://zoom/-1')).toEqual({ kind: 'zoom', delta: -1 })
    expect(parsePanelAction('orca-menubar://open-worktree/repo%3A%3A%2Fa%2Fb')).toEqual({
      kind: 'open-worktree',
      worktreeId: 'repo::/a/b'
    })
    expect(parsePanelAction('orca-menubar://quit')).toEqual({ kind: 'quit' })

    expect(parsePanelAction('https://example.com')).toBeNull()
    expect(parsePanelAction('orca-menubar://voice/yes')).toBeNull()
    expect(parsePanelAction('orca-menubar://zoom/5')).toBeNull()
    expect(parsePanelAction('orca-menubar://quit/now')).toBeNull()
    expect(parsePanelAction('orca-menubar://open-worktree/%E0%A4%A')).toBeNull()
    expect(parsePanelAction('orca-menubar://shell/rm')).toBeNull()
  })
})
