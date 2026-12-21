import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { join } from 'node:path'
import type { SavedLogin } from './chrome-follow-types'
import { claudeCookiesOnly } from './chrome-switch-plan'

// claude.ai cookies per account (by Claude's accountUuid, as Cave kept them), encrypted with Orca's
// safeStorage. Chrome's copies live in `custom-claude-chrome`, the Orca browser's in
// `custom-claude-browser` (same format and key): each side reads the other's too and takes the newer,
// so an account signed in once on either needs no second sign-in. Only claude.ai cookies go in or
// come out. Values never logged. No Electron here: the caller hands in the folders and the cipher.

export type CookieCipher = {
  /** False while safeStorage cannot be used at all (locked Keychain, withheld): nothing is decided then. */
  available: () => Promise<boolean>
  encrypt: (plain: string) => Promise<Buffer>
  decrypt: (data: Buffer) => Promise<string>
}

export type CookieFiles = {
  load: (id: string) => Promise<SavedLogin>
  save: (id: string, cookies: unknown[]) => Promise<boolean>
  readMarker: (name: string) => string | null
  writeMarker: (name: string, value: string | null) => void
}

export const safeId = (id: string): string => id.replace(/[^\w-]/g, '_')

/** Temp file, then rename: Orca quitting mid-write never leaves half a file. */
export function writeFileAtomic(path: string, data: string | Buffer, mode?: number): void {
  const tmp = `${path}.tmp-${process.pid}`
  try {
    writeFileSync(tmp, data, mode === undefined ? undefined : { mode })
    renameSync(tmp, path)
  } catch (error) {
    rmSync(tmp, { force: true })
    throw error
  }
}

type Read = { kind: 'ok'; cookies: unknown[]; mtime: number } | { kind: 'missing' | 'locked' }

export function createCookieFiles(opts: {
  dir: () => string
  fallbackDir: () => string
  cipher: CookieCipher
}): CookieFiles {
  const folder = (): string => {
    const path = opts.dir()
    mkdirSync(path, { recursive: true })
    return path
  }

  async function readCookieFile(path: string): Promise<Read> {
    let data: Buffer
    let mtime: number
    try {
      if (!existsSync(path)) {
        return { kind: 'missing' }
      }
      data = readFileSync(path)
      mtime = statSync(path).mtimeMs
    } catch {
      return { kind: 'missing' }
    }
    let plain: string
    try {
      plain = await opts.cipher.decrypt(data)
    } catch {
      // A locked safeStorage says nothing about the file; one the working key cannot open is lost.
      return (await opts.cipher.available().catch(() => false))
        ? { kind: 'missing' }
        : { kind: 'locked' }
    }
    try {
      const cookies = claudeCookiesOnly(JSON.parse(plain))
      return cookies.length > 0 ? { kind: 'ok', cookies, mtime } : { kind: 'missing' }
    } catch {
      return { kind: 'missing' }
    }
  }

  return {
    async load(id) {
      const file = `${safeId(id)}.cookies`
      const own = await readCookieFile(join(folder(), file))
      const other = await readCookieFile(join(opts.fallbackDir(), file))
      const found = [own, other].filter((r): r is Extract<Read, { kind: 'ok' }> => r.kind === 'ok')
      if (found.length > 0) {
        const newest = found.reduce((a, b) => (b.mtime > a.mtime ? b : a))
        return { kind: 'ok', cookies: newest.cookies }
      }
      return own.kind === 'locked' || other.kind === 'locked'
        ? { kind: 'locked' }
        : { kind: 'missing' }
    },
    async save(id, cookies) {
      const kept = claudeCookiesOnly(cookies)
      if (kept.length === 0) {
        return false
      }
      try {
        const data = await opts.cipher.encrypt(JSON.stringify(kept))
        writeFileAtomic(join(folder(), `${safeId(id)}.cookies`), data, 0o600)
        return true
      } catch {
        return false
      }
    },
    readMarker(name) {
      try {
        const path = join(folder(), name)
        return existsSync(path) ? readFileSync(path, 'utf8').trim() || null : null
      } catch {
        return null
      }
    },
    writeMarker(name, value) {
      const path = join(folder(), name)
      if (value === null) {
        rmSync(path, { force: true })
      } else {
        writeFileAtomic(path, value)
      }
    }
  }
}
