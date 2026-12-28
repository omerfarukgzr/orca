import { defineMethod } from '../../main/runtime/rpc/core'
import type { OrcaRuntimeService } from '../../main/runtime/orca-runtime'
import {
  RemoteMicChunk,
  RemoteMicHandle,
  RemoteMicStart
} from '../../shared/rpc-contract/speech/remote-mic-params'
import { isCustomFeatureEnabled } from '../features'
import { RemoteMicHost, type RemoteMicTerminal } from './remote-mic-host'
import { isClaudeVoiceTapOn, openRemoteMicPlayer } from './remote-mic-player'
import type { RemoteMicStartResult } from './remote-mic-types'

// One per Mac: it has one default input.
const host = new RemoteMicHost({
  openPlayer: () => openRemoteMicPlayer(),
  isVoiceTapOn: isClaudeVoiceTapOn
})

function terminalOf(runtime: OrcaRuntimeService, handle: string): RemoteMicTerminal {
  return {
    send: (text) =>
      runtime.parts.input.sendTerminal(
        handle,
        { text, enter: false, interrupt: false },
        { inputKind: 'driving', inputSource: 'desktop' }
      ),
    readScreen: async () =>
      (await runtime.parts.queries.readTerminal(handle, { screen: true })).tail
  }
}

export const REMOTE_MIC_METHODS = [
  defineMethod({
    name: 'remoteMic.start',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: 'refused' },
    params: RemoteMicStart,
    handler: async (params, { runtime }): Promise<RemoteMicStartResult> =>
      process.platform === 'darwin' && isCustomFeatureEnabled('remote-mic')
        ? host.start(params.micId, terminalOf(runtime, params.terminal))
        : { status: 'pass-through', reason: 'off' }
  }),
  defineMethod({
    name: 'remoteMic.chunk',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: 'refused' },
    params: RemoteMicChunk,
    handler: (params) => host.chunk(params.micId, params.seq, params.audioBase64)
  }),
  defineMethod({
    name: 'remoteMic.finish',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: 'refused' },
    params: RemoteMicHandle,
    handler: (params) => host.finish(params.micId)
  }),
  defineMethod({
    name: 'remoteMic.cancel',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: 'refused' },
    params: RemoteMicHandle,
    handler: async (params) => {
      await host.cancel(params.micId, 'viewer')
      return { ok: true as const }
    }
  })
]
