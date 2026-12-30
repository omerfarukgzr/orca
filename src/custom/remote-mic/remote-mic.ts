// Viewer side: a space on a paired Mac's empty Claude prompt opens THIS Mac's microphone and sends
// it there; the next space sends the words, Esc drops them. Every other key goes its usual way.
import type { Terminal } from '@xterm/xterm'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { RuntimeRpcCallError } from '@/runtime/rpc/calls/runtime-rpc-result'
import { getRemoteRuntimePtyOwner } from '@/runtime/hosted-terminals/identity/remote-runtime-pty-owner'
import { isPassiveTerminalInputReport } from '@/components/terminal-pane/input/terminal-passive-input-report'
import { isXtermMouseReport } from '@/components/terminal-pane/input/pointer/terminal-pointer-input-sequences'
import { useAppStore } from '@/store/index'
import { createNonSecureContextUuid } from '../../shared/identifiers/non-secure-context-uuid'
import { customLog } from '../event-log/custom-log'
import { isCustomFeatureEnabled } from '../features'
import { openMicCapture, type MicCapture } from './remote-mic-capture'
import {
  failureText,
  microphoneErrorText,
  showRemoteMicFailure,
  showRemoteMicLinkLost
} from './remote-mic-messages'
import { isAtEmptyClaudePrompt, watchFocusLeft } from './remote-mic-terminal'
import {
  REMOTE_MIC_SILENT_LINK_MS,
  type RemoteMicChunkResult,
  type RemoteMicFinishResult,
  type RemoteMicStartResult
} from './remote-mic-types'

const START_TIMEOUT_MS = 12_000
/** The host first plays what a stalled link left queued, up to a silent link's worth. */
const FINISH_TIMEOUT_MS = 30_000
const RESEND_MS = 500
/** The host ended while an answer took this long: it gave up on the link, not Claude on the words. */
const STALLED_LINK_MS = 5_000
/** A key typed this recently may not be on the screen yet, so an empty prompt proves nothing. */
const ECHO_MS = 1_000
/** Closer spaces than this are one held key. */
const KEY_REPEAT_MS = 150
/** A host that does not take the microphone gets its spaces directly for this long. */
const PASS_THROUGH_MEMORY_MS = 60_000

// Esc and Ctrl+C, plain or in the Kitty keyboard form Claude turns on.
// eslint-disable-next-line no-control-regex
const CANCEL_KEY = /^(?:\x1b|\x03|\x1b\[27(?:;1)?u|\x1b\[99[:\d]*;5u)$/

type Session = {
  micId: string
  target: { kind: 'environment'; environmentId: string }
  terminal: Terminal
  forward: (data: string) => void
  phase: 'starting' | 'recording' | 'finishing' | 'ended'
  capture: MicCapture | null
  /** Said before the host was ready; sent first. */
  waiting: string[]
  /** Typed while the recording was being undone; delivered after that. */
  typed: string
  seq: number
  inFlight: Set<Promise<void>>
  slowestChunkMs: number
  answeredAt: number
  startedAt: number
  unwatch: () => void
}

let active: Session | null = null
let lastSpaceAt = 0
const lastTypedAt = new WeakMap<Terminal, number>()
const passThroughUntil = new Map<string, number>()

/** True when the key was taken. Runs on every key, so everything but a space returns at once. */
export function takeRemoteMicInput(
  terminal: Terminal,
  ptyId: string | null,
  data: string,
  forward: (data: string) => void
): boolean {
  const isSpace = data === ' '
  const now = Date.now()
  if (!active && !isSpace) {
    if (!isXtermMouseReport(data) && !isPassiveTerminalInputReport(data)) {
      lastTypedAt.set(terminal, now)
    }
    return false
  }
  const isRepeat = isSpace && now - lastSpaceAt < KEY_REPEAT_MS
  if (isSpace) {
    lastSpaceAt = now
  }
  if (active) {
    return active.terminal === terminal && takeWhileActive(active, data, isRepeat)
  }
  const owner = ptyId ? getRemoteRuntimePtyOwner(ptyId) : null
  if (
    isRepeat ||
    now - (lastTypedAt.get(terminal) ?? 0) < ECHO_MS ||
    !owner ||
    now < (passThroughUntil.get(owner.target.environmentId) ?? 0) ||
    !isCustomFeatureEnabled('remote-mic', useAppStore.getState().settings) ||
    !isAtEmptyClaudePrompt(terminal)
  ) {
    return false
  }
  void begin(terminal, owner, forward)
  return true
}

function takeWhileActive(session: Session, data: string, isRepeat: boolean): boolean {
  if (isXtermMouseReport(data) || isPassiveTerminalInputReport(data)) {
    return false
  }
  const isCancelKey = CANCEL_KEY.test(data)
  if (hasEnded(session)) {
    // Its Esc is on the way to Claude; keys typed meanwhile follow it.
    session.typed += isCancelKey ? '' : data
    return true
  }
  if (isCancelKey && session.phase !== 'finishing') {
    void cancel(session, 'key')
    return true
  }
  if (data === ' ') {
    if (session.phase === 'recording' && !isRepeat) {
      void finish(session)
    }
    return true
  }
  if (session.phase === 'starting') {
    // Typing on means the space was one too.
    session.typed += ` ${data}`
    void cancel(session, 'typed')
    return true
  }
  return false
}

async function begin(
  terminal: Terminal,
  owner: NonNullable<ReturnType<typeof getRemoteRuntimePtyOwner>>,
  forward: (data: string) => void
): Promise<void> {
  const session: Session = {
    micId: createNonSecureContextUuid(),
    target: owner.target,
    terminal,
    forward,
    phase: 'starting',
    capture: null,
    waiting: [],
    typed: '',
    seq: 0,
    inFlight: new Set(),
    slowestChunkMs: 0,
    answeredAt: Date.now(),
    startedAt: Date.now(),
    unwatch: () => {}
  }
  active = session
  try {
    const capture = await openMicCapture({
      onFrame: (audio) => sendFrame(session, audio),
      onLost: () => {
        showRemoteMicFailure('Mikrofon bağlantısı kesildi.')
        void cancel(session, 'microphone-lost')
      }
    })
    if (hasEnded(session)) {
      capture.stop()
      return settle(session, 'cancelled-early')
    }
    session.capture = capture
  } catch (error) {
    showRemoteMicFailure(microphoneErrorText(error))
    return settle(session, 'microphone-failed')
  }
  const result = await startOnHost(session, owner.terminal)
  if (result.status === 'recording' && !hasEnded(session)) {
    session.phase = 'recording'
    session.answeredAt = Date.now()
    session.unwatch = watchFocusLeft(terminal, () => void cancel(session, 'focus-left'))
    customLog('remote-mic', 'viewer started', {
      micId: session.micId,
      ms: Date.now() - session.startedAt,
      hostMs: result.readyMs
    })
    for (const audio of session.waiting.splice(0)) {
      sendFrame(session, audio)
    }
    return
  }
  if (result.status === 'pass-through') {
    if (result.reason !== 'already-recording') {
      passThroughUntil.set(owner.target.environmentId, Date.now() + PASS_THROUGH_MEMORY_MS)
    }
    session.typed ||= ' '
  } else if (result.status === 'failed') {
    showRemoteMicFailure(failureText(result.reason))
  }
  settle(session, result.status === 'recording' ? 'cancelled-early' : result.reason)
}

async function startOnHost(session: Session, terminal: string): Promise<RemoteMicStartResult> {
  try {
    return await callRuntimeRpc<RemoteMicStartResult>(
      session.target,
      'remoteMic.start',
      { micId: session.micId, terminal },
      { timeoutMs: START_TIMEOUT_MS }
    )
  } catch (error) {
    // A host Orca from before this feature: the space is only a space there.
    if (error instanceof RuntimeRpcCallError && error.code === 'method_not_found') {
      return { status: 'pass-through', reason: 'off' }
    }
    void cancelOnHost(session)
    return { status: 'failed', reason: 'not-listening' }
  }
}

function sendFrame(session: Session, audioBase64: string): void {
  if (session.phase === 'starting') {
    session.waiting.push(audioBase64)
    return
  }
  if (hasEnded(session)) {
    return
  }
  const seq = session.seq
  session.seq += 1
  const sent = deliver(session, seq, audioBase64).finally(() => session.inFlight.delete(sent))
  session.inFlight.add(sent)
}

async function deliver(session: Session, seq: number, audioBase64: string): Promise<void> {
  const sentAt = Date.now()
  const result = await callUntilAnswered<RemoteMicChunkResult>(session, 'remoteMic.chunk', {
    seq,
    audioBase64
  })
  const tookMs = Date.now() - sentAt
  session.slowestChunkMs = Math.max(session.slowestChunkMs, tookMs)
  if (hasEnded(session) || result?.status === 'recording') {
    return
  }
  if (!result || tookMs >= STALLED_LINK_MS) {
    loseLink(session)
  } else {
    settle(session, 'host-ended')
  }
}

/** Repeats a call the host takes only once, until it answers; null when the link is lost. */
async function callUntilAnswered<Result>(
  session: Session,
  method: 'remoteMic.chunk' | 'remoteMic.finish' | 'remoteMic.cancel',
  params: { seq?: number; audioBase64?: string } = {}
): Promise<Result | null> {
  const timeoutMs = method === 'remoteMic.finish' ? FINISH_TIMEOUT_MS : REMOTE_MIC_SILENT_LINK_MS
  for (;;) {
    const answer = await callRuntimeRpc<Result>(
      session.target,
      method,
      { micId: session.micId, ...params },
      { timeoutMs, skipCompatibilityCheck: true }
    ).catch(() => null)
    if (answer) {
      session.answeredAt = Date.now()
      return answer
    }
    const isUnwanted = hasEnded(session) && method !== 'remoteMic.cancel'
    if (isUnwanted || Date.now() - session.answeredAt >= REMOTE_MIC_SILENT_LINK_MS) {
      return null
    }
    await new Promise((resolve) => setTimeout(resolve, RESEND_MS))
  }
}

/** Never cancels: the host sends what it heard, now if this still reaches it, else by itself. */
function loseLink(session: Session): void {
  showRemoteMicLinkLost()
  settle(session, 'link-lost')
  void callRuntimeRpc(
    session.target,
    'remoteMic.finish',
    { micId: session.micId },
    { timeoutMs: FINISH_TIMEOUT_MS, skipCompatibilityCheck: true }
  ).catch(() => undefined)
}

async function finish(session: Session): Promise<void> {
  session.phase = 'finishing'
  session.unwatch()
  const tappedAt = Date.now()
  await session.capture?.stopAfterFrame()
  await Promise.all(session.inFlight)
  if (hasEnded(session)) {
    return
  }
  const result = await callUntilAnswered<RemoteMicFinishResult>(session, 'remoteMic.finish')
  if (result) {
    settle(session, result.status, {
      drainMs: result.drainMs,
      sendMs: Date.now() - tappedAt
    })
  } else {
    loseLink(session)
  }
}

/** Closes the microphone at once; while starting, begin() settles once the host has answered. */
async function cancel(session: Session, reason: string): Promise<void> {
  if (hasEnded(session)) {
    return
  }
  const wasStarting = session.phase === 'starting'
  session.phase = 'ended'
  session.capture?.stop()
  session.unwatch()
  await cancelOnHost(session)
  if (!wasStarting) {
    settle(session, reason)
  }
}

/** Keeps trying over a stalled link: a host that never hears of it would send the words. */
async function cancelOnHost(session: Session): Promise<void> {
  session.answeredAt = Date.now()
  await callUntilAnswered(session, 'remoteMic.cancel')
}

function settle(session: Session, reason: string, extra: Record<string, unknown> = {}): void {
  session.phase = 'ended'
  session.capture?.stop()
  session.unwatch()
  if (active !== session) {
    return
  }
  active = null
  customLog('remote-mic', 'viewer ended', {
    micId: session.micId,
    reason,
    chunks: session.seq,
    slowestChunkMs: session.slowestChunkMs,
    ms: Date.now() - session.startedAt,
    ...extra
  })
  if (session.typed) {
    session.forward(session.typed)
  }
}

function hasEnded(session: Session): boolean {
  return session.phase === 'ended'
}
