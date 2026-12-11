import { describe, expect, it } from 'vitest'
import { parsePanelAction } from './panel-html'

describe('parsePanelAction', () => {
  it('accepts only the panel verbs with their exact arguments', () => {
    expect(parsePanelAction('orca-menubar://voice/true')).toEqual({ kind: 'voice', on: true })
    expect(parsePanelAction('orca-menubar://zoom/-1')).toEqual({ kind: 'zoom', delta: -1 })
    expect(parsePanelAction('orca-menubar://open/tab%3A1%2Fa')).toEqual({
      kind: 'open',
      key: 'tab:1/a'
    })
    expect(parsePanelAction('orca-menubar://clear-all')).toEqual({ kind: 'clear-all' })
    expect(parsePanelAction('orca-menubar://quit')).toEqual({ kind: 'quit' })

    expect(parsePanelAction('https://example.com')).toBeNull()
    expect(parsePanelAction('orca-menubar://voice/yes')).toBeNull()
    expect(parsePanelAction('orca-menubar://zoom/5')).toBeNull()
    expect(parsePanelAction('orca-menubar://quit/now')).toBeNull()
    expect(parsePanelAction('orca-menubar://clear/%E0%A4%A')).toBeNull()
    expect(parsePanelAction('orca-menubar://shell/rm')).toBeNull()
  })
})
