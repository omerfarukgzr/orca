import { expect, it, vi } from 'vitest'
import type { RuntimeMobileSessionTabsResult } from '../../shared/remote-runtime/session-graph/runtime-session-contracts'
import { getHandoffLinks, recordHostHandoffs, subscribeHandoffLinks } from './handoff-links-live'
import { setHostHandoffLinks, withHandoffOpeners } from './host-links'

const frame = (...ids: string[]) =>
  ({
    worktree: 'wt',
    tabs: ids.map((id) => ({ type: 'terminal', id: `${id}::l`, parentTabId: id, leafId: 'l' }))
  }) as unknown as RuntimeMobileSessionTabsResult

it('carries a handoff from the host’s link file to this window’s ids for the same tabs', () => {
  setHostHandoffLinks({ child: 'opener' })
  const sent = withHandoffOpeners(frame('opener', 'child'))
  // What arrives is JSON.
  recordHostHandoffs('imac', 'wt', JSON.parse(JSON.stringify(sent)).tabs)
  expect(getHandoffLinks()).toEqual({ 'web-terminal-child': 'web-terminal-opener' })
})

it('follows a removed link and leaves other workspaces alone', () => {
  setHostHandoffLinks({ child: 'opener', far: 'opener' })
  recordHostHandoffs('imac', 'wt', withHandoffOpeners(frame('child')).tabs)
  recordHostHandoffs('imac', 'wt2', withHandoffOpeners(frame('far')).tabs)
  recordHostHandoffs('imac', 'wt', frame('child').tabs)
  expect(getHandoffLinks()).toEqual({ 'web-terminal-far': 'web-terminal-opener' })
})

it('wakes readers only when a link changed', () => {
  const listener = vi.fn()
  recordHostHandoffs('imac', 'wt3', frame('a').tabs)
  const stop = subscribeHandoffLinks(listener)
  recordHostHandoffs('imac', 'wt3', frame('a').tabs)
  expect(listener).not.toHaveBeenCalled()
  setHostHandoffLinks({ a: 'b' })
  recordHostHandoffs('imac', 'wt3', withHandoffOpeners(frame('a')).tabs)
  recordHostHandoffs('imac', 'wt3', withHandoffOpeners(frame('a')).tabs)
  expect(listener).toHaveBeenCalledTimes(1)
  stop()
})

it('names the tabs to publish again, and passes a frame without handoffs through', () => {
  setHostHandoffLinks({ a: 'b', c: 'd' })
  expect(setHostHandoffLinks({ a: 'x', e: 'f', c: 'd' })).toEqual(new Set(['a', 'e']))
  const plain = frame('z')
  expect(withHandoffOpeners(plain)).toBe(plain)
})
