// The conversation whose reply is being read aloud on this Mac. Safe for main, preload and renderer.

export const SPEAKING_READ_CHANNEL = 'custom:speaking-tab:read'
export const SPEAKING_CHANGED_CHANNEL = 'custom:speaking-tab:changed'

export type Speaking = {
  sessionId: string
  /** The speaker's own ORCA_TAB_ID, as its host names it; a background conversation may carry another tab's. */
  tabId: string
}

export type SpeakingBridge = {
  read: () => Promise<Speaking | null>
  onChange: (listener: (speaking: Speaking | null) => void) => () => void
}

declare global {
  // oxlint-disable-next-line typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface Window {
    orcaSpeaking?: SpeakingBridge
  }
}
