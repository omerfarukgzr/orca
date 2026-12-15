// Handoff links: which session a followed handoff (orca-devret) was opened from. Safe for main, preload and renderer.

export const HANDOFF_LINKS_READ_CHANNEL = 'custom:handoff-links:read'
export const HANDOFF_LINKS_CHANGED_CHANNEL = 'custom:handoff-links:changed'
export const HANDOFF_LINKS_WRITE_CHANNEL = 'custom:handoff-links:write'

/** orca-devret writes this file: child tab id → the tab that opened and follows it. */
export const HANDOFF_LINKS_FILE = '.config/orca-devir/baglar.json'

/** Child tab id (Orca's terminal tab entity id) → parent tab id. */
export type HandoffLinks = Record<string, string>

export type HandoffLinksBridge = {
  read: () => Promise<HandoffLinks>
  onChange: (listener: (links: HandoffLinks) => void) => () => void
  /** Records child → parent links, e.g. for handoffs reopened under their reopened opener. */
  write: (links: HandoffLinks) => Promise<void>
}

/** Accepts `{child: {ebeveyn: parent}}` (orca-devret's shape) and drops anything else. */
export function parseHandoffLinks(raw: unknown): HandoffLinks {
  const links: HandoffLinks = {}
  if (!raw || typeof raw !== 'object') {
    return links
  }
  for (const [child, value] of Object.entries(raw as Record<string, unknown>)) {
    const parent =
      value && typeof value === 'object' ? Reflect.get(value as object, 'ebeveyn') : undefined
    if (typeof parent === 'string' && parent && parent !== child) {
      links[child] = parent
    }
  }
  return links
}

declare global {
  // oxlint-disable-next-line typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface Window {
    orcaHandoffLinks?: HandoffLinksBridge
  }
}
