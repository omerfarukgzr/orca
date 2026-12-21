import type { ExtReply, ListenState } from './chrome-ext-link'
import type { ClaudeChromeNote } from './chrome-note-types'
import type { KnownAccount } from './chrome-switch-plan'

// What the Chrome follow (chrome-follow.ts) reads and does, as plugged in by chrome-session-switch.ts
// and by the tests' fakes.

/** A saved login: `missing` (never saved), `locked` (saved but safeStorage cannot open it now). */
export type SavedLogin =
  | { kind: 'ok'; cookies: unknown[] }
  | { kind: 'missing' }
  | { kind: 'locked' }

export type ChromeFollowDeps = {
  enabled: () => boolean
  activeAccount: () => string | null
  known: () => KnownAccount[]
  link: {
    ensure: () => Promise<ListenState>
    waitFor: (ms: number, cancelled: () => boolean) => Promise<boolean>
    ask: (message: ExtReply, timeoutMs?: number) => Promise<ExtReply | null>
    connected: () => boolean
    isOpen: () => boolean
    close: () => void
  }
  store: {
    load: (id: string) => Promise<SavedLogin>
    save: (id: string, cookies: unknown[]) => Promise<boolean>
    readBound: () => string | null
    writeBound: (id: string | null) => void
    readPending: () => string | null
    writePending: (id: string | null) => void
  }
  login: {
    /** Null when Claude in Chrome ended up signed in, else the step it stopped at. */
    press: (email: string, superseded: () => boolean) => Promise<string | null>
    consentOpen: () => Promise<boolean>
  }
  note: (note: ClaudeChromeNote) => void
  log: (event: string, data?: Record<string, unknown>) => void
  sleep: (ms: number) => Promise<void>
  now: () => number
}

export type ChromeFollow = {
  /** Called after every switch Orca makes; Claude Code's switch never waits for it. */
  follow: () => void
  /** A hello from the bridge: takes up a pending switch, else keeps the login Chrome is on. */
  hello: () => void
  /** Opens or closes the bridge's port as the feature is turned on or off. */
  followSetting: () => void
  /** Resolves once every queued run has finished (tests, shutdown). */
  idle: () => Promise<void>
}
