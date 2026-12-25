import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { NotificationDispatchRequest } from '../shared/notifications/notification-settings-types'
import { ANSWER_WAIT_MS, sendWithClaudeAnswer } from './claude-notice-wait'

type Row = {
  state: 'done' | 'working'
  lastAssistantMessage?: string
  lastAssistantMessageIsToolOutput?: boolean
}

const finish: NotificationDispatchRequest = {
  source: 'agent-task-complete',
  agentType: 'claude',
  agentState: 'done'
}

function pane(first: Row) {
  let row = first
  const listeners = new Set<() => void>()
  return {
    listeners,
    set: (next: Row) => {
      row = next
      listeners.forEach((listener) => listener())
    },
    source: {
      read: () => row,
      subscribe: (listener: () => void) => {
        listeners.add(listener)
        return () => void listeners.delete(listener)
      }
    }
  }
}

describe('sendWithClaudeAnswer', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('sends the text that arrives after the finish, once', () => {
    const p = pane({ state: 'done' })
    const send = vi.fn()
    sendWithClaudeAnswer(finish, p.source, null, send)
    expect(send).not.toHaveBeenCalled()
    p.set({ state: 'done', lastAssistantMessage: '🔇 Rapor düzeldi.' })
    vi.advanceTimersByTime(ANSWER_WAIT_MS)
    expect(send).toHaveBeenCalledTimes(1)
    expect(send).toHaveBeenCalledWith({
      ...finish,
      agentLastAssistantMessage: '🔇 Rapor düzeldi.'
    })
    expect(p.listeners.size).toBe(0)
  })

  it('takes text the row already has', () => {
    const send = vi.fn()
    const p = pane({ state: 'done', lastAssistantMessage: 'Hazır.' })
    sendWithClaudeAnswer(finish, p.source, null, send)
    expect(send).toHaveBeenCalledWith({ ...finish, agentLastAssistantMessage: 'Hazır.' })
    expect(p.listeners.size).toBe(0)
  })

  it('gives up at the limit and never uses tool output', () => {
    const send = vi.fn()
    const p = pane({
      state: 'done',
      lastAssistantMessage: 'ls çıktısı',
      lastAssistantMessageIsToolOutput: true
    })
    sendWithClaudeAnswer(finish, p.source, null, send)
    vi.advanceTimersByTime(ANSWER_WAIT_MS - 1)
    expect(send).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(send).toHaveBeenCalledWith(finish)
  })

  it('does not take the next turn’s text', () => {
    const send = vi.fn()
    const p = pane({ state: 'done' })
    sendWithClaudeAnswer(finish, p.source, null, send)
    p.set({ state: 'working', lastAssistantMessage: 'yeni tur' })
    expect(send).toHaveBeenCalledWith(finish)
  })

  it('does not hold a permission wait, another agent or a finish with text', () => {
    for (const request of [
      { ...finish, agentState: 'waiting' as const },
      { ...finish, agentType: 'codex' as const },
      { ...finish, agentLastAssistantMessage: 'Bitti.' }
    ]) {
      const send = vi.fn()
      sendWithClaudeAnswer(request, pane({ state: 'done' }).source, null, send)
      expect(send).toHaveBeenCalledWith(request)
    }
  })
})
