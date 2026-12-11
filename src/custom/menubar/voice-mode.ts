import { runProcess } from '@orca/process-host'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

// Shared with the "Sesli" status-bar plugin (~/Developer/kisisel/orca-sesli-mod).
export function voiceFlagPath(): string {
  return join(homedir(), '.claude', 'voice', 'acik')
}

export function isVoiceModeOn(): boolean {
  return existsSync(voiceFlagPath())
}

export function setVoiceMode(on: boolean): void {
  const flag = voiceFlagPath()
  if (on) {
    mkdirSync(dirname(flag), { recursive: true })
    writeFileSync(flag, '')
    return
  }
  rmSync(flag, { force: true })
  void runProcess({ program: '/usr/bin/pkill', args: ['-x', 'say'], timeoutMs: 5000 }).catch(
    () => {}
  )
}
