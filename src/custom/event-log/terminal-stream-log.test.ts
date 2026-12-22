import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TerminalStreamOpcode } from '../../shared/terminal/stream/terminal-stream-protocol'

const log = vi.hoisted(() => vi.fn())
vi.mock('./custom-log', () => ({ logEvent: log }))

import {
  countStreamFrame,
  startStreamHealth,
  startStreamStep,
  stopStreamHealth,
  streamHealth
} from './terminal-stream-log'

const events = (): string[] => log.mock.calls.map((call) => String(call[1]))

describe('terminal stream log', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    log.mockClear()
  })
  afterEach(() => vi.useRealTimers())

  it('reports a step that never gets an answer', () => {
    startStreamStep('host', 'snapshot-answer', { streamId: 4 })
    vi.advanceTimersByTime(5_000)
    expect(log).toHaveBeenCalledWith('stream', 'snapshot-answer-waiting', {
      side: 'host',
      streamId: 4,
      ms: 5_000
    })
  })

  it('writes one line with the duration for a step that is answered', () => {
    const end = startStreamStep('host', 'subscribe', { streamId: 1 })
    vi.advanceTimersByTime(40)
    end('live')
    end('failed')
    vi.advanceTimersByTime(10_000)
    expect(log.mock.calls).toEqual([
      ['stream', 'subscribe', { side: 'host', streamId: 1, outcome: 'live', ms: 40 }]
    ])
  })

  it('counts frames per connection and writes health only while frames move', () => {
    const link = {}
    startStreamHealth(link, 'view', () => ({ streams: 1 }))
    vi.advanceTimersByTime(60_000)
    expect(events()).toEqual([])

    countStreamFrame(link, 'view', 'sent', TerminalStreamOpcode.Input)
    countStreamFrame(link, 'view', 'received', TerminalStreamOpcode.Output)
    countStreamFrame(link, 'view', 'received', TerminalStreamOpcode.Output)
    vi.advanceTimersByTime(60_000)
    expect(log).toHaveBeenCalledExactlyOnceWith(
      'stream',
      'health',
      expect.objectContaining({ streams: 1, sent: { Input: 1 }, received: { Output: 2 } })
    )
    expect(streamHealth({})).toEqual({})

    stopStreamHealth(link)
    countStreamFrame(link, 'view', 'sent', TerminalStreamOpcode.Input)
    vi.advanceTimersByTime(120_000)
    expect(events()).toEqual(['health'])
  })
})
