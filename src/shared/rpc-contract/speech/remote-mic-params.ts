// Fork (src/custom/remote-mic): the viewing Mac's microphone, played into a terminal on this host.
import * as z from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { requiredString } from '../rpc-param-primitives'
import {
  DICTATION_SAMPLE_RATE,
  isValidAudioBase64,
  MAX_DICTATION_AUDIO_CHUNK_BASE64_LENGTH
} from './speech-params'

/** 16-bit mono PCM; what the dictation worklet captures and the host helper plays. */
export const REMOTE_MIC_SAMPLE_RATE = DICTATION_SAMPLE_RATE

export const RemoteMicStart = lazyZodSchema(() =>
  z.object({
    micId: requiredString('Missing microphone ID'),
    terminal: requiredString('Missing terminal handle')
  })
)

export const RemoteMicChunk = lazyZodSchema(() =>
  z.object({
    micId: requiredString('Missing microphone ID'),
    seq: z.number().int().nonnegative(),
    audioBase64: requiredString('Missing audio chunk')
      .refine(
        (value) => value.length <= MAX_DICTATION_AUDIO_CHUNK_BASE64_LENGTH,
        'Audio chunk is too large'
      )
      .refine(isValidAudioBase64, 'Audio chunk must be base64')
  })
)

export const RemoteMicHandle = lazyZodSchema(() =>
  z.object({ micId: requiredString('Missing microphone ID') })
)
