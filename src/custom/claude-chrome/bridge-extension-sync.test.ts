import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import * as fsp from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { syncBridgeExtension } from './bridge-extension-sync'

// The bridge's copy outside Orca.app, run on real temp folders: the folder Chrome loads is only ever
// the old bridge whole or the new one whole.

vi.mock('node:fs/promises', async (importOriginal) => {
  const real = await importOriginal<typeof fsp>()
  return { ...real, cp: vi.fn(real.cp), rename: vi.fn(real.rename) }
})

const BRIDGE = join(__dirname, 'bridge-extension')
const FILES = ['background.js', 'manifest.json', 'session.js']

let root: string
let source: string
let target: string

const list = (dir: string): string[] => readdirSync(dir).sort()
const read = (dir: string): Record<string, string> =>
  Object.fromEntries(list(dir).map((n) => [n, readFileSync(join(dir, n), 'utf8')]))

function setVersion(dir: string, version: string): void {
  const path = join(dir, 'manifest.json')
  const manifest = JSON.parse(readFileSync(path, 'utf8'))
  manifest.version = version
  writeFileSync(path, JSON.stringify(manifest, null, 2))
}

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'orca-bridge-sync-'))
  source = join(root, 'Orca.app-Resources', 'orca-chrome-bridge')
  target = join(root, 'userData', 'chrome-bridge')
  cpSync(BRIDGE, source, { recursive: true })
  mkdirSync(join(root, 'userData'))
  const real = await vi.importActual<typeof fsp>('node:fs/promises')
  vi.mocked(fsp.cp).mockImplementation(real.cp)
  vi.mocked(fsp.rename).mockImplementation(real.rename)
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

describe('syncBridgeExtension', () => {
  it('copies the bridge on first launch: exactly its three files', async () => {
    expect(await syncBridgeExtension(source, target)).toEqual({ ok: true, copied: true })
    expect(list(target)).toEqual(FILES)
    expect(read(target)).toEqual(read(source))
    expect(list(join(root, 'userData'))).toEqual(['chrome-bridge'])
  })

  it('leaves the folder alone when the version and files are the same', async () => {
    await syncBridgeExtension(source, target)
    const before = statSync(target).ino
    vi.mocked(fsp.cp).mockClear()
    vi.mocked(fsp.rename).mockClear()
    expect(await syncBridgeExtension(source, target)).toEqual({ ok: true, copied: false })
    expect(fsp.cp).not.toHaveBeenCalled()
    expect(fsp.rename).not.toHaveBeenCalled()
    expect(statSync(target).ino).toBe(before)
  })

  it('replaces the folder whole when the version differs', async () => {
    setVersion(source, '1.22')
    await syncBridgeExtension(source, target)
    setVersion(source, '2.0')
    expect(await syncBridgeExtension(source, target)).toEqual({ ok: true, copied: true })
    expect(JSON.parse(readFileSync(join(target, 'manifest.json'), 'utf8')).version).toBe('2.0')
    expect(list(target)).toEqual(FILES)
    expect(list(join(root, 'userData'))).toEqual(['chrome-bridge'])
  })

  it('replaces the folder when a file changed but the version did not', async () => {
    await syncBridgeExtension(source, target)
    writeFileSync(join(source, 'session.js'), '// new session.js\n')
    expect(await syncBridgeExtension(source, target)).toEqual({ ok: true, copied: true })
    expect(readFileSync(join(target, 'session.js'), 'utf8')).toBe('// new session.js\n')
  })

  it('drops a stray file so only the three files remain', async () => {
    await syncBridgeExtension(source, target)
    writeFileSync(join(target, 'stray.txt'), 'x')
    mkdirSync(join(target, '_metadata'))
    expect(await syncBridgeExtension(source, target)).toEqual({ ok: true, copied: true })
    expect(list(target)).toEqual(FILES)
  })

  it('every moment Chrome could look, the folder is the old bridge whole or the new one whole', async () => {
    setVersion(source, '1.22')
    await syncBridgeExtension(source, target)
    const old = read(target)
    setVersion(source, '2.0')
    const want = read(source)
    const seen: string[] = []
    const real = await vi.importActual<typeof fsp>('node:fs/promises')
    const look = (): void => {
      let now: Record<string, string> | null = null
      try {
        now = read(target)
      } catch {
        seen.push('missing')
        return
      }
      expect([old, want]).toContainEqual(now)
      seen.push(JSON.parse(now['manifest.json']).version)
    }
    vi.mocked(fsp.cp).mockImplementation(async (...args) => {
      look()
      await real.cp(...(args as Parameters<typeof real.cp>))
      look()
    })
    vi.mocked(fsp.rename).mockImplementation(async (from, to) => {
      look()
      await real.rename(from, to)
      look()
    })
    expect(await syncBridgeExtension(source, target)).toEqual({ ok: true, copied: true })
    look()
    // Missing only between the two renames, never with half the files.
    expect(seen).toEqual(['1.22', '1.22', '1.22', 'missing', 'missing', '2.0', '2.0'])
  })

  it('a copy that fails midway leaves the old bridge whole and no temp folder', async () => {
    setVersion(source, '1.22')
    await syncBridgeExtension(source, target)
    const old = read(target)
    setVersion(source, '2.0')
    vi.mocked(fsp.cp).mockImplementation(async (_from, to) => {
      mkdirSync(String(to))
      writeFileSync(join(String(to), 'manifest.json'), '{')
      throw Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' })
    })
    const result = await syncBridgeExtension(source, target)
    expect(result).toEqual({ ok: false, error: 'ENOSPC: no space left on device' })
    expect(read(target)).toEqual(old)
    expect(list(join(root, 'userData'))).toEqual(['chrome-bridge'])
  })

  it('a failed swap puts the old bridge back', async () => {
    await syncBridgeExtension(source, target)
    const old = read(target)
    writeFileSync(join(source, 'session.js'), '// new\n')
    const real = await vi.importActual<typeof fsp>('node:fs/promises')
    vi.mocked(fsp.rename).mockImplementation(async (from, to) => {
      if (String(from).includes('.tmp-')) {
        throw Object.assign(new Error('EPERM: operation not permitted'), { code: 'EPERM' })
      }
      await real.rename(from, to)
    })
    const result = await syncBridgeExtension(source, target)
    expect(result.ok).toBe(false)
    expect(read(target)).toEqual(old)
    expect(list(join(root, 'userData'))).toEqual(['chrome-bridge'])
  })

  it('clears what a launch that quit mid-copy left', async () => {
    await syncBridgeExtension(source, target)
    mkdirSync(`${target}.tmp-99-1`)
    writeFileSync(join(`${target}.tmp-99-1`, 'manifest.json'), '{')
    mkdirSync(`${target}.old-99-1`)
    expect(await syncBridgeExtension(source, target)).toEqual({ ok: true, copied: false })
    expect(list(join(root, 'userData'))).toEqual(['chrome-bridge'])
  })

  it('says so when Orca.app has no bridge, and keeps the copy it had', async () => {
    await syncBridgeExtension(source, target)
    rmSync(source, { recursive: true })
    const result = await syncBridgeExtension(source, target)
    expect(result.ok).toBe(false)
    expect(list(target)).toEqual(FILES)
  })
})
