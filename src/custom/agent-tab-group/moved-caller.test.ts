import { describe, expect, it } from 'vitest'
import { withConversationTab } from './moved-caller'

const row = (tabId: string, session: string, receivedAt = 1) => ({
  paneKey: `${tabId}:leaf`,
  tabId,
  providerSession: { key: 'session_id' as const, id: session },
  receivedAt
})
const rows = () => [row('first', 's-first'), row('film', 's-film')]

describe('withConversationTab', () => {
  it('names the tab showing the conversation, not the one the service inherited', () => {
    expect(
      withConversationTab(
        { callerTabId: 'first', callerSessionId: 's-film', splitFromTabId: 'first' },
        rows
      )
    ).toEqual({ callerTabId: 'film', callerSessionId: 's-film', splitFromTabId: 'film' })
  })

  it('keeps a tab that does show the conversation, even when another shows it too', () => {
    const asked = { callerTabId: 'first', callerSessionId: 's-first' }
    expect(withConversationTab(asked, () => [...rows(), row('copy', 's-first', 9)])).toBe(asked)
  })

  it('takes the latest of several tabs', () => {
    const asked = { callerTabId: 'first', callerSessionId: 's-film' }
    const found = withConversationTab(asked, () => [...rows(), row('film-new', 's-film', 5)])
    expect(found.callerTabId).toBe('film-new')
  })

  it('leaves the request alone for an unknown conversation, none, or no tab', () => {
    for (const asked of [
      { callerTabId: 'first', callerSessionId: 'nested' },
      { callerTabId: 'first' },
      { callerSessionId: 's-film' }
    ]) {
      expect(withConversationTab(asked, rows)).toBe(asked)
    }
  })
})
