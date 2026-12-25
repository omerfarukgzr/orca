// Over Relay every terminal of a host shares one `terminal.multiplex` stream. One of them closing
// (`end` with its `streamId`) must leave the stream, and so the other terminals, working both ways.
import { afterEach, expect, it, vi } from 'vitest'
import { subscribeRemoteRuntimeTransport } from '../shared/remote-runtime/requests/remote-runtime-subscription-transport'
import { defineStreamingMethod } from '../main/runtime/rpc/core'
import { startOneLinkHostBehindCell } from '../main/runtime/rpc/testing/one-link-host-behind-cell'

const released = vi.fn()

const terminals = defineStreamingMethod({
  name: 'test.terminals',
  permission: 'workspace',
  share: 'not-shared',
  params: null,
  handler: (_params, { registerBinaryMessageHandler, sendBinary, signal }, emit) =>
    new Promise<void>((resolve) => {
      registerBinaryMessageHandler!((bytes) => {
        if (bytes[0] === 0) {
          emit({ type: 'end' })
          return
        }
        sendBinary!(bytes)
      })
      signal?.addEventListener('abort', () => {
        released()
        resolve()
      })
      emit({ type: 'ready' })
      emit({ type: 'end', streamId: 3, verdict: 'exited' })
    })
})

const cleanups: (() => Promise<void> | void)[] = []
afterEach(async () => {
  released.mockClear()
  for (const cleanup of cleanups.splice(0).toReversed()) {
    await cleanup()
  }
})

it(
  'keeps the shared terminal stream open when one terminal ends, and ends it on its own end',
  async () => {
    const { connection, link } = await startOneLinkHostBehindCell([terminals], cleanups)
    const events: unknown[] = []
    const echoed: number[] = []
    const stream = await subscribeRemoteRuntimeTransport(
      connection,
      'test.terminals',
      null,
      10_000,
      {
        onResponse: (response) => events.push(response.ok ? response.result : response.error),
        onBinary: (bytes) => echoed.push(...bytes),
        onError: () => {}
      }
    )
    await vi.waitFor(() =>
      expect(events).toEqual([
        { type: 'ready' },
        { type: 'terminal-ended', ended: { streamId: 3, verdict: 'exited' } }
      ])
    )

    expect(stream.sendBinary(Uint8Array.of(7))).toBe(true)
    // Before the echo comes the host's end for older windows, as a binary error frame.
    await vi.waitFor(() => expect(echoed.at(-1)).toBe(7))
    expect(released).not.toHaveBeenCalled()

    stream.sendBinary(Uint8Array.of(0))
    await vi.waitFor(() => expect(released).toHaveBeenCalledTimes(1))
    await vi.waitFor(() => expect(link.getDiagnostics().subscriptionCount).toBe(0))
    expect(stream.sendBinary(Uint8Array.of(8))).toBe(false)
  },
  // A real host through a stand-in Relay cell.
  30_000
)
