// The Chrome follow's line in the Claude account menu. Safe for main, preload and renderer.

export const CLAUDE_CHROME_NOTE_READ_CHANNEL = 'custom:claude-chrome:note-read'
export const CLAUDE_CHROME_NOTE_CHANGED_CHANNEL = 'custom:claude-chrome:note-changed'

/** waiting: the user has a step to take and Orca goes on after it. failed: Orca stopped. */
export type ClaudeChromeNote = { state: 'waiting' | 'failed'; text: string } | null

export type ClaudeChromeNoteBridge = {
  read: () => Promise<ClaudeChromeNote>
  onChange: (listener: (note: ClaudeChromeNote) => void) => () => void
}

declare global {
  // oxlint-disable-next-line typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface Window {
    orcaClaudeChrome?: ClaudeChromeNoteBridge
  }
}
