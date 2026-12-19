// Desktop Relay pairing (desktop-relay-pairing): keeps a Relay-paired server's resume credential on
// disk, as the phone keeps it in its keychain, so a restart or a new build does not need a new pair.
// Upstream keeps it for the app run only (runtime-environment-relay-link.ts). Main process only.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { SharedHostLinkEntry } from '../../shared/remote-runtime/relay/client/shared-host-relay-link'
import { writeSecureFile } from '../../shared/secure-storage/secure-file'
import { isDesktopRelayPairingOn } from '../features'

const FILENAME = 'custom-relay-resume.json'

type FileShape = { v: 1; entries: Record<string, SharedHostLinkEntry> }

let userDataPath: (() => string) | null = null
let cache: Map<string, SharedHostLinkEntry> | null = null

/** Main registers where its user data lives; until then nothing is read or kept. */
export function setRelayResumeUserDataPath(path: (() => string) | null): void {
  userDataPath = path
  cache = null
}

/** The device token never lands on disk: entries are named by its hash. */
export function relayResumeKey(identity: string): string {
  return createHash('sha256').update(identity).digest('hex')
}

function filePath(): string | null {
  return userDataPath ? join(userDataPath(), FILENAME) : null
}

function load(): Map<string, SharedHostLinkEntry> {
  if (cache) {
    return cache
  }
  cache = new Map()
  const path = filePath()
  if (!path) {
    return cache
  }
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as Partial<FileShape>
    if (parsed?.v === 1 && parsed.entries && typeof parsed.entries === 'object') {
      for (const [key, entry] of Object.entries(parsed.entries)) {
        if (entry && typeof entry === 'object') {
          cache.set(key, entry)
        }
      }
    }
  } catch {
    // Missing or unreadable: start empty; the next save writes a fresh file.
  }
  return cache
}

function write(): void {
  const path = filePath()
  if (!path || !cache) {
    return
  }
  const contents: FileShape = { v: 1, entries: Object.fromEntries(cache) }
  try {
    writeSecureFile(path, JSON.stringify(contents), { durable: true })
  } catch (error) {
    console.warn('[custom-relay-resume] could not keep the Relay credential', error)
  }
}

function active(): boolean {
  return userDataPath !== null && isDesktopRelayPairingOn()
}

/** The kept link entry of a Relay pairing (by its connection identity), when the feature is on. */
export function keptRelayResume(identity: string): SharedHostLinkEntry | undefined {
  return active() ? load().get(relayResumeKey(identity)) : undefined
}

/** Keeps a link entry the moment it changes: a pending resume must be on disk before its install. */
export function keepRelayResume(identity: string, entry: SharedHostLinkEntry): void {
  if (!active()) {
    return
  }
  load().set(relayResumeKey(identity), entry)
  write()
}

/** Drops every entry no current pairing holds the token of (a removed or re-paired server). */
export function pruneRelayResume(liveIdentities: readonly string[]): void {
  // An empty list may be a store not read yet: never take every kept credential on that.
  if (userDataPath === null || liveIdentities.length === 0) {
    return
  }
  const entries = load()
  const live = new Set(liveIdentities.map(relayResumeKey))
  let changed = false
  for (const key of entries.keys()) {
    if (!live.has(key)) {
      entries.delete(key)
      changed = true
    }
  }
  if (changed) {
    write()
  }
}
