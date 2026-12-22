// This Mac's default microphone as 100 ms frames of 16-bit PCM, on Orca's own dictation worklet.
import captureWorkletUrl from '@/components/dictation/dictation-capture-worklet?worker&url'
import {
  DICTATION_CAPTURE_WORKLET_NAME,
  type DictationCaptureWorkletMessage,
  type DictationCaptureWorkletOptions
} from '@/components/dictation/dictation-capture-worklet-protocol'
import { buildAudioCaptureConstraints } from '@/components/dictation/microphone-devices'
import { REMOTE_MIC_SAMPLE_RATE } from '../../shared/rpc-contract/speech/remote-mic-params'

const FRAME_MS = 100
const WORKLET_OPTIONS: DictationCaptureWorkletOptions = {
  outputSampleRate: REMOTE_MIC_SAMPLE_RATE,
  frameSamples: (REMOTE_MIC_SAMPLE_RATE * FRAME_MS) / 1000,
  levelWindowMs: 1000
}

export type MicCapture = {
  stop: () => void
  /** Stops once the frame being filled has left, so the last word is whole. */
  stopAfterFrame: () => Promise<void>
}

function toBase64Pcm(samples: Float32Array): string {
  const bytes = new Uint8Array(samples.length * 2)
  const view = new DataView(bytes.buffer)
  samples.forEach((sample, index) => {
    view.setInt16(index * 2, Math.round(Math.max(-1, Math.min(1, sample)) * 32767), true)
  })
  return btoa(String.fromCharCode(...bytes))
}

export async function openMicCapture(args: {
  onFrame: (audioBase64: string) => void
  onLost: () => void
}): Promise<MicCapture> {
  const stream = await navigator.mediaDevices.getUserMedia(buildAudioCaptureConstraints(null))
  // The hardware rate, resampled in the worklet: forcing 16 kHz can give silence on macOS.
  const context = new AudioContext()
  let stopped = false
  const stop = (): void => {
    if (stopped) {
      return
    }
    stopped = true
    stream.getTracks().forEach((track) => track.stop())
    void context.close()
  }
  try {
    await Promise.all([context.resume(), context.audioWorklet.addModule(captureWorkletUrl)])
    const worklet = new AudioWorkletNode(context, DICTATION_CAPTURE_WORKLET_NAME, {
      channelCount: 1,
      channelCountMode: 'explicit',
      processorOptions: WORKLET_OPTIONS
    })
    worklet.port.onmessage = ({ data }: MessageEvent<DictationCaptureWorkletMessage>) => {
      if (!stopped && data.type === 'frame') {
        args.onFrame(toBase64Pcm(data.samples))
      }
    }
    context.createMediaStreamSource(stream).connect(worklet)
    worklet.connect(context.destination)
    stream.getAudioTracks()[0]?.addEventListener('ended', () => !stopped && args.onLost())
  } catch (error) {
    stop()
    throw error
  }
  return {
    stop,
    stopAfterFrame: async () => {
      await new Promise((resolve) => setTimeout(resolve, FRAME_MS + 20))
      stop()
    }
  }
}
