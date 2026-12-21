// The Chrome follow's line in the Claude account menu. Safe for main, preload and renderer.

export const CLAUDE_CHROME_NOTE_READ_CHANNEL = 'custom:claude-chrome:note-read'
export const CLAUDE_CHROME_NOTE_CHANGED_CHANNEL = 'custom:claude-chrome:note-changed'

/** waiting: the user has a step to take and Orca goes on after it. failed: Orca stopped.
 *  `install_bridge`: the note offers the bridge's "Chrome'a ekle" step. */
export type ClaudeChromeNote = {
  state: 'waiting' | 'failed'
  text: string
  action?: 'install_bridge'
} | null

/** Orca's Chrome bridge as the accounts settings show it. connected: on the current version.
 *  outdated: an older bridge (Cave's) is connected. offline: seen before, not connected now (Chrome
 *  closed). missing: never connected to this Orca. */
export type ClaudeChromeBridgeState = 'connected' | 'outdated' | 'offline' | 'missing'
export type ClaudeChromeBridge = {
  state: ClaudeChromeBridgeState
  version: string | null
  /** Why Orca could not copy the bridge to its folder outside Orca.app; null when it could. */
  copyError: string | null
}

export const CLAUDE_CHROME_BRIDGE_READ_CHANNEL = 'custom:claude-chrome:bridge-read'
export const CLAUDE_CHROME_BRIDGE_CHANGED_CHANNEL = 'custom:claude-chrome:bridge-changed'
export const CLAUDE_CHROME_BRIDGE_INSTALL_CHANNEL = 'custom:claude-chrome:bridge-install'

export type ClaudeChromeNoteBridge = {
  read: () => Promise<ClaudeChromeNote>
  onChange: (listener: (note: ClaudeChromeNote) => void) => () => void
  readBridge: () => Promise<ClaudeChromeBridge>
  onBridgeChange: (listener: (bridge: ClaudeChromeBridge) => void) => () => void
  /** Refreshes the bridge's folder, shows it in Finder and opens chrome://extensions. */
  installBridge: () => Promise<void>
}

declare global {
  // oxlint-disable-next-line typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface Window {
    orcaClaudeChrome?: ClaudeChromeNoteBridge
  }
}
