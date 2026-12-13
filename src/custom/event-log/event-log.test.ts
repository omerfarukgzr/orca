import { beforeEach, describe, expect, it } from 'vitest'
import {
  currentCause,
  customLog,
  installEventLogSink,
  logEvent,
  noteInputEvent,
  resetEventLogForTests
} from './custom-log'
import { CUSTOM_FEATURES_SETTING } from '../features'
import {
  formatEventLine,
  isEventLogEnabled,
  sanitizeRendererLine,
  type EventLine
} from './event-log-types'
import { describeShortcut, type KeyLike } from './renderer/describe-input'
import { diffLayout, type LayoutSnapshot } from './renderer/layout-diff'
import { followStore } from './renderer/install'

const key = (over: Partial<KeyLike>): KeyLike => ({
  key: 'a',
  code: 'KeyA',
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  ...over
})

const tab = (id: string, groupId = 'g1', worktreeId = 'wt1', contentType = 'terminal') => ({
  id,
  groupId,
  worktreeId,
  contentType,
  label: `t-${id}`,
  customLabel: null
})

function layout(over: Partial<LayoutSnapshot> = {}): LayoutSnapshot {
  return {
    activeWorktreeId: 'wt1',
    activeView: 'terminal',
    unifiedTabsByWorktree: { wt1: [tab('a')] },
    groupsByWorktree: { wt1: [{ id: 'g1', activeTabId: 'a' }] },
    activeGroupIdByWorktree: { wt1: 'g1' },
    ...over
  }
}

describe('event line format', () => {
  it('writes one JSON line with a fixed key order', () => {
    const line: EventLine = {
      data: { a: 1 },
      event: 'opened',
      kind: 'tab',
      src: 'orca',
      win: 2,
      proc: 'renderer',
      seq: 7,
      ts: '2026-12-13T10:00:00.000Z'
    }
    const text = formatEventLine(line)
    expect(text.endsWith('\n')).toBe(true)
    expect(text.split('\n')).toHaveLength(2)
    expect(Object.keys(JSON.parse(text))).toEqual([
      'ts',
      'seq',
      'proc',
      'win',
      'src',
      'kind',
      'event',
      'data'
    ])
  })

  it('replaces oversized data with a short preview', () => {
    const text = formatEventLine({
      ts: 't',
      seq: 1,
      proc: 'main',
      src: 'custom:x',
      kind: 'hook',
      event: 'big',
      data: { blob: 'x'.repeat(10_000) }
    })
    const parsed = JSON.parse(text)
    expect(text.length).toBeLessThan(1000)
    expect(parsed.data.truncated).toBe(true)
  })

  it('takes proc and window from main, not from the renderer, and drops bad shapes', () => {
    const line = sanitizeRendererLine(
      { ts: 't', seq: 1, proc: 'main', win: 99, src: 'orca', kind: 'click', event: 'pointerdown' },
      3
    )
    expect(line?.proc).toBe('renderer')
    expect(line?.win).toBe(3)
    expect(
      sanitizeRendererLine({ ts: 't', seq: 1, src: 'orca', kind: 'nope', event: 'x' }, 1)
    ).toBeNull()
    expect(
      sanitizeRendererLine({ ts: 't', seq: 1, src: 'evil', kind: 'hook', event: 'x' }, 1)
    ).toBeNull()
  })

  it('is on by default and follows customFeatures.enabled["event-log"]', () => {
    expect(isEventLogEnabled({})).toBe(true)
    expect(
      isEventLogEnabled({ [CUSTOM_FEATURES_SETTING]: { enabled: { 'event-log': false } } })
    ).toBe(false)
  })
})

describe('customLog', () => {
  let lines: EventLine[]
  let clock = 0
  let on = true

  beforeEach(() => {
    lines = []
    clock = 1_000
    on = true
    resetEventLogForTests(() => clock)
  })

  it('tags hook lines with custom:<hook> and kind hook', () => {
    installEventLogSink({ proc: 'renderer', write: (l) => lines.push(l), isEnabled: () => on })
    customLog('project-view', 'row-clicked', { worktreeId: 'wt1' })
    expect(lines[0]).toMatchObject({
      proc: 'renderer',
      src: 'custom:project-view',
      kind: 'hook',
      event: 'row-clicked',
      data: { worktreeId: 'wt1' }
    })
  })

  it('keeps lines written before the sink exists and writes nothing while off', () => {
    customLog('early', 'before-install')
    installEventLogSink({ proc: 'main', write: (l) => lines.push(l), isEnabled: () => on })
    expect(lines.map((l) => [l.proc, l.src])).toEqual([['main', 'custom:early']])
    on = false
    expect(logEvent('click', 'pointerdown')).toBeNull()
    expect(lines).toHaveLength(1)
  })

  it('names the last click as cause only within the window', () => {
    installEventLogSink({ proc: 'renderer', write: (l) => lines.push(l), isEnabled: () => on })
    const click = logEvent('click', 'pointerdown')
    noteInputEvent(click)
    clock += 1_400
    expect(currentCause()).toBe(click)
    clock += 200
    expect(currentCause()).toBeUndefined()
  })

  it('links a tab opened right after a click to that click', () => {
    let listener: ((state: LayoutSnapshot) => void) | null = null
    let state = layout()
    followStore({
      getState: () => state,
      subscribe: (l) => {
        listener = l
        return () => undefined
      }
    })
    installEventLogSink({ proc: 'renderer', write: (l) => lines.push(l), isEnabled: () => on })
    const click = logEvent('click', 'pointerdown')
    noteInputEvent(click)
    clock += 300
    state = layout({ unifiedTabsByWorktree: { wt1: [tab('a'), tab('b')] } })
    listener!(state)
    expect(lines.find((l) => l.event === 'opened')?.data).toMatchObject({
      tabId: 'b',
      cause: click
    })
  })
})

describe('shortcut filter', () => {
  it('never logs plain typing', () => {
    expect(describeShortcut(key({}), false)).toBeNull()
    expect(describeShortcut(key({ shiftKey: true, key: 'A' }), true)).toBeNull()
    expect(describeShortcut(key({ key: 'Enter', code: 'Enter' }), false)).toBeNull()
    expect(describeShortcut(key({ key: 'Escape', code: 'Escape' }), false)).toBeNull()
  })

  it('skips lone modifiers, repeats and ⌥ in text fields', () => {
    expect(
      describeShortcut(key({ key: 'Meta', code: 'MetaLeft', metaKey: true }), false)
    ).toBeNull()
    expect(describeShortcut(key({ metaKey: true, repeat: true }), false)).toBeNull()
    expect(describeShortcut(key({ key: '@', code: 'KeyQ', altKey: true }), true)).toBeNull()
  })

  it('names shortcuts by physical key', () => {
    expect(
      describeShortcut(key({ key: 'T', code: 'KeyT', metaKey: true, shiftKey: true }), true)
    ).toBe('Meta+Shift+T')
    expect(describeShortcut(key({ key: '†', code: 'KeyT', altKey: true }), false)).toBe('Alt+T')
    expect(describeShortcut(key({ key: 'c', code: 'KeyC', ctrlKey: true }), true)).toBe('Ctrl+C')
  })
})

describe('layout diff', () => {
  it('reports nothing when the watched slices are the same objects', () => {
    const state = layout()
    expect(diffLayout(state, { ...state })).toEqual([])
  })

  it('reports an opened tab and the switch to it', () => {
    const before = layout()
    const after = layout({
      unifiedTabsByWorktree: { wt1: [tab('a'), tab('b', 'g1', 'wt1', 'browser')] },
      groupsByWorktree: { wt1: [{ id: 'g1', activeTabId: 'b' }] }
    })
    expect(diffLayout(before, after)).toEqual([
      {
        kind: 'tab',
        event: 'opened',
        data: { tabId: 'b', type: 'browser', title: 't-b', worktree: 'wt1', group: 'g1' }
      },
      {
        kind: 'tab',
        event: 'activated',
        data: {
          worktree: 'wt1',
          tabId: 'b',
          fromTabId: 'a',
          type: 'browser',
          title: 't-b',
          group: 'g1'
        }
      }
    ])
  })

  it('reports a closed tab', () => {
    const before = layout({ unifiedTabsByWorktree: { wt1: [tab('a'), tab('b')] } })
    const after = layout({ unifiedTabsByWorktree: { wt1: [tab('a')] } })
    expect(diffLayout(before, after)).toEqual([
      {
        kind: 'tab',
        event: 'closed',
        data: { tabId: 'b', type: 'terminal', title: 't-b', worktree: 'wt1', group: 'g1' }
      }
    ])
  })

  it('reports a split as a new group, the move into it and the focus change', () => {
    const before = layout({ unifiedTabsByWorktree: { wt1: [tab('a'), tab('b')] } })
    const after = layout({
      unifiedTabsByWorktree: { wt1: [tab('a'), tab('b', 'g2')] },
      groupsByWorktree: {
        wt1: [
          { id: 'g1', activeTabId: 'a' },
          { id: 'g2', activeTabId: 'b' }
        ]
      },
      activeGroupIdByWorktree: { wt1: 'g2' }
    })
    expect(diffLayout(before, after).map((c) => c.event)).toEqual([
      'moved',
      'group-created',
      'group-activated',
      'activated'
    ])
  })

  it('reports worktree and view switches', () => {
    const before = layout()
    const after = layout({ activeWorktreeId: 'wt2', activeView: 'settings' })
    expect(diffLayout(before, after)).toEqual([
      { kind: 'worktree', event: 'activated', data: { from: 'wt1', to: 'wt2' } },
      { kind: 'view', event: 'changed', data: { from: 'terminal', to: 'settings' } }
    ])
  })

  it('logs a restored worktree as one line, not one per tab', () => {
    const before = layout()
    const restored = ['a', 'b', 'c', 'd'].map((id) => tab(id, 'g9', 'wt2'))
    const after = layout({
      unifiedTabsByWorktree: { ...before.unifiedTabsByWorktree, wt2: restored },
      groupsByWorktree: { ...before.groupsByWorktree, wt2: [{ id: 'g9', activeTabId: 'a' }] },
      activeGroupIdByWorktree: { ...before.activeGroupIdByWorktree, wt2: 'g9' }
    })
    const changes = diffLayout(before, after)
    expect(changes.filter((c) => c.event === 'opened')).toHaveLength(0)
    expect(changes[0]).toEqual({
      kind: 'tab',
      event: 'restored',
      data: { worktree: 'wt2', count: 4 }
    })
  })
})
