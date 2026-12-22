import { expect, it } from 'vitest'
import type { AppState } from '../../renderer/src/store/types'
import type { RuntimeMobileSessionBrowserTab } from '../../shared/remote-runtime/session-graph/runtime-mobile-session-tab-contracts'
import { getHostSeenPages, hostPageNamesPatch, recordHostPages } from './host-pages'

const row = (id: string, over: Partial<RuntimeMobileSessionBrowserTab> = {}) =>
  ({
    type: 'browser',
    id: `tab-${id}`,
    title: 'Risale Online',
    browserWorkspaceId: `ws-${id}`,
    browserPageId: id,
    url: 'http://localhost:5211/',
    faviconUrl: null,
    ...over
  }) as RuntimeMobileSessionBrowserTab

const drawn = (id: string) =>
  ({
    browserPagesByWorkspace: { [`ws-${id}`]: [{ id, title: '', url: '', faviconUrl: null }] },
    browserTabsByWorktree: {
      wt: [{ id: `ws-${id}`, activePageId: id, title: '', url: '', faviconUrl: null }]
    }
  }) as unknown as Pick<AppState, 'browserPagesByWorkspace' | 'browserTabsByWorktree'>

it('names a page whose row arrived before the frame that draws it, then settles', () => {
  recordHostPages('imac', 'wt', [row('p1', { seenOnHost: true })])
  const state = drawn('p1')
  const patch = hostPageNamesPatch(state, 'imac', ['wt'])
  expect(patch?.browserTabsByWorktree?.wt?.[0]?.title).toBe('Risale Online')
  expect(patch?.browserPagesByWorkspace?.['ws-p1']?.[0]?.title).toBe('Risale Online')
  expect(hostPageNamesPatch({ ...state, ...patch }, 'imac', ['wt'])).toBeNull()
  expect(getHostSeenPages().has('p1')).toBe(true)
})

it('leaves other servers’ pages and this desktop’s own webview pages alone', () => {
  recordHostPages('imac', 'wt', [row('p2', { placement: { kind: 'client' } as never })])
  expect(hostPageNamesPatch(drawn('p2'), 'imac', ['wt'])).toBeNull()
  recordHostPages('imac', 'wt', [row('p2')])
  expect(hostPageNamesPatch(drawn('p2'), 'other', ['wt'])).toBeNull()
  expect(getHostSeenPages().has('p2')).toBe(false)
})
