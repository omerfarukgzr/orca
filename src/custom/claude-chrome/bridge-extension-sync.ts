import { cp, readFile, readdir, rename, rm } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'

// Copies the bridge from Orca.app into a folder that outlives every install, so Chrome's unpacked
// extension never points into the app bundle (kur.sh moves the old app away, and Chrome's file
// picker cannot open a .app). No Electron here: the caller hands in both folders.

export type BridgeSyncResult = { ok: true; copied: boolean } | { ok: false; error: string }

/** Every file of a flat folder with its bytes; null when the folder is not there. */
async function readFolder(dir: string): Promise<Map<string, Buffer> | null> {
  let entries
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return null
    }
    throw error
  }
  const files = new Map<string, Buffer>()
  for (const entry of entries) {
    // A subfolder (or a link) is never part of the bridge: the folder then differs and is replaced.
    files.set(entry.name, entry.isFile() ? await readFile(join(dir, entry.name)) : Buffer.alloc(0))
  }
  return files
}

function sameFiles(a: Map<string, Buffer>, b: Map<string, Buffer> | null): boolean {
  if (!b || a.size !== b.size) {
    return false
  }
  for (const [name, data] of a) {
    const other = b.get(name)
    if (!other || !other.equals(data)) {
      return false
    }
  }
  return true
}

/** Temp and old folders an earlier launch left when Orca quit mid-copy. */
async function removeLeftovers(target: string): Promise<void> {
  const parent = dirname(target)
  const prefix = `${basename(target)}.`
  const names = await readdir(parent).catch(() => [] as string[])
  await Promise.all(
    names
      .filter((n) => n.startsWith(`${prefix}tmp-`) || n.startsWith(`${prefix}old-`))
      .map((n) => rm(join(parent, n), { recursive: true, force: true }))
  )
}

/**
 * Makes `target` hold exactly `source`'s files. Nothing is written when every file already matches
 * (the manifest's version is one of them). Otherwise the copy is made whole in a sibling temp folder
 * and then renamed into place, so Chrome only ever finds the old folder or the new one, never part of
 * one; between the two renames the folder is missing for an instant, not for an install.
 */
export async function syncBridgeExtension(
  source: string,
  target: string
): Promise<BridgeSyncResult> {
  const stamp = `${process.pid}-${Date.now()}`
  const tmp = `${target}.tmp-${stamp}`
  const old = `${target}.old-${stamp}`
  try {
    const want = await readFolder(source)
    if (!want || want.size === 0) {
      return { ok: false, error: `paketteki köprü klasörü yok (${source})` }
    }
    await removeLeftovers(target)
    if (sameFiles(want, await readFolder(target))) {
      return { ok: true, copied: false }
    }
    await cp(source, tmp, { recursive: true, errorOnExist: true, force: false })
    if (!sameFiles(want, await readFolder(tmp))) {
      throw new Error('kopya paketteki köprüyle aynı değil')
    }
    let hadOld = true
    try {
      await rename(target, old)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw error
      }
      hadOld = false
    }
    try {
      await rename(tmp, target)
    } catch (error) {
      if (hadOld) {
        await rename(old, target).catch(() => {})
      }
      throw error
    }
    await rm(old, { recursive: true, force: true })
    return { ok: true, copied: true }
  } catch (error) {
    await rm(tmp, { recursive: true, force: true }).catch(() => {})
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}
