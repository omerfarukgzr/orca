import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { isClaudeRecording, isEmptyClaudePrompt } from './claude-prompt-screen'
import { RemoteMicHost } from './remote-mic-host'
import { REMOTE_MIC_SILENT_LINK_MS } from './remote-mic-types'

const RULE = '─'.repeat(40)
const idle = ['⏺ REC · tap to send yazısı burada', '', '', RULE, '❯ ', RULE, '  bypass permissions']
const recording = [' eski yazı', '          ⏺ REC · tap to send', RULE, '❯ Merhaba▅', RULE]

const cell = (chars: string, muted = false) => ({ chars, muted })

it('reads the prompt box, not the conversation above it', () => {
  expect(isClaudeRecording(recording)).toBe(true)
  expect(isClaudeRecording(idle)).toBe(false)
  const prompt = [cell('❯'), cell('\u00a0')]
  const at = (cells: ReturnType<typeof cell>[], cursorColumn = 2) =>
    isEmptyClaudePrompt({ above: RULE, below: RULE, cells, cursorColumn })
  expect(at([...prompt, cell('T', true), cell('r', true), cell('')])).toBe(true)
  // Words in the prompt, with the cursor moved to their start.
  expect(at([...prompt, cell('a')])).toBe(false)
  expect(at([...prompt, cell('')], 3)).toBe(false)
})

/** A Claude that taps and cancels like the real one, and a device that plays in real time. */
function setup() {
  const claude = { recording: false, sent: false, keys: [] as string[] }
  const device = { heard: '', samples: 0, playedAtTap: -1, open: false }
  const host = new RemoteMicHost({
    isVoiceTapOn: async () => true,
    openPlayer: async () => {
      device.open = true
      return {
        write: (pcm) => {
          device.heard += pcm.toString('latin1')
          setTimeout(() => (device.samples += pcm.length / 2), 500)
        },
        played: () => device.samples,
        close: async () => void (device.open = false)
      }
    }
  })
  const terminal = {
    send: async (key: string) => {
      claude.keys.push(key)
      if (key === ' ' && claude.recording) {
        device.playedAtTap = device.samples
        claude.sent = true
      }
      claude.recording = key === ' ' && !claude.recording
    },
    readScreen: async () => (claude.recording ? recording : idle)
  }
  return { claude, device, host, terminal }
}
const audio = (text: string): string => Buffer.from(text, 'latin1').toString('base64')

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

it('plays audio in order and taps to send only after all of it was heard', async () => {
  const { claude, device, host, terminal } = setup()
  expect(await host.start('m', terminal)).toMatchObject({ status: 'recording' })
  host.chunk('m', 1, audio('ccdd'))
  host.chunk('m', 0, audio('aabb'))
  host.chunk('m', 0, audio('aabb'))
  const finished = host.finish('m')
  await vi.advanceTimersByTimeAsync(5_000)
  expect(await finished).toMatchObject({ status: 'sent' })
  expect(device).toMatchObject({ heard: 'aabbccdd', playedAtTap: 4, open: false })
  expect(claude.keys).toEqual([' ', ' '])
})

it('sends every word that arrived when the viewer goes silent, also those behind a gap', async () => {
  const { claude, device, host, terminal } = setup()
  await host.start('m', terminal)
  host.chunk('m', 0, audio('aabb'))
  host.chunk('m', 2, audio('eeff'))
  await vi.advanceTimersByTimeAsync(REMOTE_MIC_SILENT_LINK_MS - 500)
  expect(claude.recording).toBe(true)
  await vi.advanceTimersByTimeAsync(3_000)
  expect(claude).toMatchObject({ keys: [' ', ' '], sent: true })
  expect(device).toMatchObject({ heard: 'aabbeeff', playedAtTap: 4, open: false })
  expect(host.chunk('m', 1, audio('ccdd'))).toEqual({ status: 'ended' })
})

it('undoes a tap whose recording was cancelled before Claude started listening', async () => {
  const { claude, device, host, terminal } = setup()
  const started = host.start('m', terminal)
  await host.cancel('m', 'viewer')
  expect(await started).toEqual({ status: 'failed', reason: 'cancelled' })
  expect(claude.recording).toBe(false)
  expect(device.open).toBe(false)
})
