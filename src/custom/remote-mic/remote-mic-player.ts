// Runs native/remote-mic-macos: it owns the default input for as long as its stdin is open.
import { access, constants, readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { runProcess, spawnProcess } from '@orca/process-host'
import type { RemoteMicPlayer } from './remote-mic-host'
import type { RemoteMicFailure } from './remote-mic-types'

const HELPER_EXECUTABLE = 'orca-remote-mic'
export const REMOTE_MIC_DEVICE = 'BlackHole 2ch'
const READY_TIMEOUT_MS = 4_000
const CLOSE_TIMEOUT_MS = 2_000

// One per Mac, not per Orca: the default input it remembers is the Mac's.
const stateFile = (): string =>
  join(homedir(), 'Library', 'Application Support', 'orca-remote-mic', 'previous-input')
// E2E runs the shared npm Electron binary, which has no helper beside it.
const bundledHelper = (): string =>
  (import.meta.env.MODE === 'e2e' && process.env.ORCA_E2E_REMOTE_MIC_HELPER) ||
  join(dirname(process.execPath), HELPER_EXECUTABLE)

export async function openRemoteMicPlayer(
  helper: string = bundledHelper()
): Promise<RemoteMicPlayer | { failed: RemoteMicFailure }> {
  const runnable = await access(helper, constants.X_OK).then(
    () => true,
    () => false
  )
  if (!runnable) {
    return { failed: 'helper-failed' }
  }
  const child = spawnProcess({
    program: helper,
    args: ['play', REMOTE_MIC_DEVICE, stateFile()]
  })
  child.stderr?.resume()
  let played = 0
  let buffered = ''
  let markReady: (failure: RemoteMicFailure | null) => void = () => {}
  const ready = new Promise<RemoteMicFailure | null>((resolve) => (markReady = resolve))
  const exited = new Promise<boolean>((resolve) => {
    child.on('error', () => resolve(false))
    child.on('exit', (code) => resolve(code !== null))
  })
  void exited.then(() => markReady('helper-failed'))
  child.stdin?.on('error', () => undefined)
  child.stdout?.setEncoding('utf8')
  child.stdout?.on('data', (text: string) => {
    const lines = (buffered + text).split('\n')
    buffered = lines.pop() ?? ''
    for (const line of lines) {
      if (line.startsWith('played ')) {
        played = Number(line.slice('played '.length))
      } else if (line === 'ready') {
        markReady(null)
      } else if (line.startsWith('error ')) {
        markReady(line === 'error no-device' ? 'no-device' : 'helper-failed')
      }
    }
  })
  const close = async (): Promise<void> => {
    child.stdin?.end()
    const timer = setTimeout(() => child.kill('SIGKILL'), CLOSE_TIMEOUT_MS)
    const restoredItself = await exited
    clearTimeout(timer)
    if (!restoredItself) {
      await runProcess({
        program: helper,
        args: ['restore', REMOTE_MIC_DEVICE, stateFile()],
        timeoutMs: CLOSE_TIMEOUT_MS
      }).catch(() => undefined)
    }
  }
  const timer = setTimeout(() => markReady('helper-failed'), READY_TIMEOUT_MS)
  const failed = await ready
  clearTimeout(timer)
  if (failed) {
    await close()
    return { failed }
  }
  return { write: (pcm) => void child.stdin?.write(pcm), played: () => played, close }
}

/** Claude taps to record only in `/voice tap`; otherwise the space stays an ordinary one. */
export async function isClaudeVoiceTapOn(): Promise<boolean> {
  try {
    const settings = JSON.parse(await readFile(join(homedir(), '.claude', 'settings.json'), 'utf8'))
    return settings?.voice?.enabled === true && settings.voice.mode === 'tap'
  } catch {
    return false
  }
}
