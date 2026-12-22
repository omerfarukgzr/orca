// What the host answers the viewing Mac (remote-mic-host.ts → remote-mic.ts).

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
