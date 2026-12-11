import { existsSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { delimiter, join } from 'node:path'
import { hydrateShellPath } from '../../../main/startup/shell-environment/hydrate-shell-path'

function nvmBinDirs(): string[] {
  const root = join(homedir(), '.nvm', 'versions', 'node')
  try {
    return readdirSync(root)
      .toSorted()
      .toReversed()
      .map((version) => join(root, version, 'bin'))
  } catch {
    return []
  }
}

// Finder/Dock launches start with a bare PATH; these cover the usual go/brew/nvm installs.
function extraPathDirs(): string[] {
  return [
    join(homedir(), 'go', 'bin'),
    process.env.GOPATH ? join(process.env.GOPATH, 'bin') : '',
    '/opt/homebrew/bin',
    '/usr/local/go/bin',
    '/usr/local/bin',
    ...nvmBinDirs()
  ].filter(Boolean)
}

let shellSegments: Promise<string[]> | null = null

/** The user's login-shell PATH, read once through Orca's own shell probe. */
function loginShellSegments(): Promise<string[]> {
  shellSegments ??= hydrateShellPath()
    .then((result) => (result.ok ? result.segments : []))
    .catch(() => [])
  return shellSegments
}

let resolvedPath = process.env.PATH ?? ''

function joinUnique(segments: string[]): string {
  return [...new Set(segments.filter(Boolean))].join(delimiter)
}

export async function refreshSearchPath(): Promise<void> {
  resolvedPath = joinUnique([
    ...(await loginShellSegments()),
    ...(process.env.PATH ?? '').split(delimiter),
    ...extraPathDirs()
  ])
}

/** Sync variant for editor setup: the login-shell PATH may not be read yet, so the usual install dirs are added now. */
export function widenSearchPathSync(): void {
  resolvedPath = joinUnique([
    ...resolvedPath.split(delimiter),
    ...(process.env.PATH ?? '').split(delimiter),
    ...extraPathDirs()
  ])
  void refreshSearchPath()
}

export function searchPath(): string {
  return resolvedPath
}

export function findBinary(name: string): string | null {
  for (const dir of resolvedPath.split(delimiter)) {
    if (!dir) {
      continue
    }
    const candidate = join(dir, process.platform === 'win32' ? `${name}.exe` : name)
    if (existsSync(candidate)) {
      return candidate
    }
  }
  return null
}
