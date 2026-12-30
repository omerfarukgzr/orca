// Host side: one microphone at a time. Makes the virtual device the Mac's input, taps space in
// Claude, plays the viewer's audio into it, then taps again (or Esc) and gives the input back.
import { MobileDictationChunkOrder } from '../../main/runtime/speech/mobile-dictation-chunk-order'
import { REMOTE_MIC_SAMPLE_RATE } from '../../shared/rpc-contract/speech/remote-mic-params'
import { customLog } from '../event-log/custom-log'
import { isClaudeRecording } from './claude-prompt-screen'
import {
  REMOTE_MIC_SILENT_LINK_MS,
  type RemoteMicChunkResult,
  type RemoteMicFailure,
  type RemoteMicFinishResult,
  type RemoteMicStartResult
} from './remote-mic-types'

const LISTENING_TIMEOUT_MS = 4_000
const STOPPED_TIMEOUT_MS = 2_000
const SCREEN_POLL_MS = 100
const RECORDING_CHECK_MS = 500
// Claude's recorder lags the device by a little; cutting at the last sample would clip the last word.
const TAIL_MS = 300

export type RemoteMicPlayer = {
  write: (pcm: Buffer) => void
  /** Samples the device has played so far. */
  played: () => number
  /** Ends playback and gives the previous input back. */
  close: () => Promise<void>
}

export type RemoteMicHostDeps = {
  openPlayer: () => Promise<RemoteMicPlayer | { failed: RemoteMicFailure }>
  isVoiceTapOn: () => Promise<boolean>
}

export type RemoteMicTerminal = {
  send: (text: string) => Promise<unknown>
  readScreen: () => Promise<readonly string[]>
}

type Session = {
  micId: string
  terminal: RemoteMicTerminal
  player: RemoteMicPlayer | null
  phase: 'starting' | 'recording' | 'finishing' | 'ended'
  order: MobileDictationChunkOrder
  written: number
  chunks: number
  startedAt: number
  /** Cancelled while starting: start() itself undoes the tap once Claude has reacted to it. */
  cancelled: string | null
  silentLink: ReturnType<typeof setTimeout> | null
  recordingCheck: ReturnType<typeof setInterval> | null
}

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

export class RemoteMicHost {
  private session: Session | null = null

  constructor(private readonly deps: RemoteMicHostDeps) {}

  async start(micId: string, terminal: RemoteMicTerminal): Promise<RemoteMicStartResult> {
    if (this.session) {
      return { status: 'failed', reason: 'busy' }
    }
    const session: Session = {
      micId,
      terminal,
      player: null,
      phase: 'starting',
      order: new MobileDictationChunkOrder(),
      written: 0,
      chunks: 0,
      startedAt: Date.now(),
      cancelled: null,
      silentLink: null,
      recordingCheck: null
    }
    this.session = session
    try {
      if (!(await this.deps.isVoiceTapOn())) {
        await this.end(session, 'voice-off')
        return { status: 'pass-through', reason: 'voice-off' }
      }
      if (await this.isRecording(session)) {
        await this.end(session, 'already-recording')
        return { status: 'pass-through', reason: 'already-recording' }
      }
      const player = await this.deps.openPlayer()
      if ('failed' in player) {
        await this.end(session, player.failed)
        return { status: 'failed', reason: player.failed }
      }
      session.player = player
      if (session.cancelled === null) {
        await terminal.send(' ')
        if (!(await this.waitForRecording(session, true, LISTENING_TIMEOUT_MS))) {
          await this.end(session, 'not-listening')
          return { status: 'failed', reason: 'not-listening' }
        }
      }
    } catch (error) {
      await this.end(session, 'start-error', { error: String(error) })
      throw error
    }
    session.phase = 'recording'
    if (session.cancelled !== null) {
      await this.abort(session, session.cancelled)
      return { status: 'failed', reason: 'cancelled' }
    }
    this.watch(session)
    const readyMs = Date.now() - session.startedAt
    customLog('remote-mic', 'host started', { micId, readyMs })
    return { status: 'recording', readyMs }
  }

  chunk(micId: string, seq: number, audioBase64: string): RemoteMicChunkResult {
    const session = this.owned(micId)
    if (session?.phase !== 'recording') {
      return { status: 'ended' }
    }
    session.silentLink?.refresh()
    for (const { audioBase64: ready } of session.order.accept(seq, {
      audioBase64,
      sampleRate: REMOTE_MIC_SAMPLE_RATE
    })) {
      this.play(session, ready)
    }
    return { status: 'recording' }
  }

  async finish(micId: string): Promise<RemoteMicFinishResult> {
    const session = this.owned(micId)
    return session ? this.send(session, 'sent') : { status: 'ended', drainMs: 0 }
  }

  /** The second tap: lets Claude hear what is still queued, then sends. */
  private async send(session: Session, reason: string): Promise<RemoteMicFinishResult> {
    const { player } = session
    if (session.phase !== 'recording' || !player) {
      return { status: 'ended', drainMs: 0 }
    }
    session.phase = 'finishing'
    this.unwatch(session)
    // Audio held behind a chunk that never came is still the user's words.
    for (const { audioBase64 } of session.order.drain()) {
      this.play(session, audioBase64)
    }
    const finishedAt = Date.now()
    let drainMs = 0
    let listening = false
    try {
      const queuedMs = ((session.written - player.played()) / REMOTE_MIC_SAMPLE_RATE) * 1000
      const deadline = finishedAt + queuedMs + 1_000
      while (player.played() < session.written && Date.now() < deadline) {
        await wait(20)
      }
      await wait(TAIL_MS)
      drainMs = Date.now() - finishedAt
      // Claude may have stopped by itself; a space then would only be a space in the words.
      listening = await this.isRecording(session)
      if (listening) {
        await session.terminal.send(' ')
        await this.waitForRecording(session, false, STOPPED_TIMEOUT_MS)
      }
    } finally {
      await this.end(session, listening ? reason : 'claude-stopped', { drainMs })
    }
    return { status: listening ? 'sent' : 'ended', drainMs }
  }

  private play(session: Session, audioBase64: string): void {
    const pcm = Buffer.from(audioBase64, 'base64')
    session.chunks += 1
    session.written += Math.floor(pcm.length / 2)
    session.player?.write(pcm)
  }

  async cancel(micId: string, reason: string): Promise<void> {
    const session = this.owned(micId)
    if (session?.phase === 'starting') {
      session.cancelled ??= reason
    } else if (session?.phase === 'recording') {
      await this.abort(session, reason)
    }
  }

  /** Esc drops the words and does nothing else, but only while Claude records. */
  private async abort(session: Session, reason: string): Promise<void> {
    if (session.phase !== 'recording') {
      return
    }
    session.phase = 'ended'
    this.unwatch(session)
    try {
      if (await this.isRecording(session)) {
        await session.terminal.send('\x1b')
        await this.waitForRecording(session, false, STOPPED_TIMEOUT_MS)
      }
    } finally {
      await this.end(session, reason)
    }
  }

  private async end(
    session: Session,
    reason: string,
    extra: Record<string, unknown> = {}
  ): Promise<void> {
    session.phase = 'ended'
    this.unwatch(session)
    const { player } = session
    session.player = null
    try {
      await player?.close()
    } finally {
      if (this.session === session) {
        this.session = null
      }
      customLog('remote-mic', 'host ended', {
        micId: session.micId,
        reason,
        chunks: session.chunks,
        audioMs: Math.round((session.written / REMOTE_MIC_SAMPLE_RATE) * 1000),
        ms: Date.now() - session.startedAt,
        ...extra
      })
    }
  }

  private watch(session: Session): void {
    session.silentLink = setTimeout(
      () => void this.send(session, 'link-silent').catch(() => undefined),
      REMOTE_MIC_SILENT_LINK_MS
    )
    let misses = 0
    session.recordingCheck = setInterval(() => {
      void this.isRecording(session)
        .then(async (recording) => {
          misses = recording ? 0 : misses + 1
          // Two in a row: one read can land in the middle of a repaint.
          if (misses === 2 && session.phase === 'recording') {
            await this.end(session, 'claude-stopped')
          }
        })
        .catch(() => undefined)
    }, RECORDING_CHECK_MS)
  }

  private unwatch(session: Session): void {
    clearTimeout(session.silentLink ?? undefined)
    clearInterval(session.recordingCheck ?? undefined)
    session.silentLink = null
    session.recordingCheck = null
  }

  private async isRecording(session: Session): Promise<boolean> {
    return isClaudeRecording(await session.terminal.readScreen())
  }

  private async waitForRecording(session: Session, on: boolean, ms: number): Promise<boolean> {
    const deadline = Date.now() + ms
    while (Date.now() < deadline) {
      if ((await this.isRecording(session)) === on) {
        return true
      }
      await wait(SCREEN_POLL_MS)
    }
    return false
  }

  private owned(micId: string): Session | null {
    return this.session?.micId === micId ? this.session : null
  }
}
