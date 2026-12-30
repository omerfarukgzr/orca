// What the host answers the viewing Mac (remote-mic-host.ts → remote-mic.ts).

/** A link silent for this long is lost, on both sides; the host then sends the words it has heard. */
export const REMOTE_MIC_SILENT_LINK_MS = 15_000

/** `recording`: Claude listens to the viewer's microphone. `pass-through`: the space is only a space. */
export type RemoteMicStartResult =
  | { status: 'recording'; readyMs: number }
  | { status: 'pass-through'; reason: 'off' | 'voice-off' | 'already-recording' }
  | { status: 'failed'; reason: RemoteMicFailure }

export type RemoteMicFailure =
  | 'busy'
  | 'no-device'
  | 'helper-failed'
  | 'not-listening'
  | 'cancelled'

/** `ended`: the host already stopped, so the viewer closes its microphone. */
export type RemoteMicChunkResult = { status: 'recording' | 'ended' }

export type RemoteMicFinishResult = { status: 'sent' | 'ended'; drainMs: number }
