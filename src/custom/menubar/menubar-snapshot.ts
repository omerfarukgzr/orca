// What the renderer hands the menu bar panel; shared by main and renderer.
export const MENUBAR_BRIDGE_KEY = '__orcaCustomMenubar'

export type MenubarNotice = {
  key: string
  worktreeId: string
  tabId: string
  project: string
  tab: string
  line: string
  state: 'working' | 'waiting' | 'done' | null
  since: number
}

export type MenubarSnapshot = {
  project: string | null
  counts: { working: number; waiting: number; done: number }
  notices: MenubarNotice[]
}

export type MenubarBridge = {
  snapshot: () => MenubarSnapshot
  open: (worktreeId: string, tabId: string) => void
  clear: (worktreeId: string, tabId: string) => void
  clearAll: () => void
  setTerminalFontSize: (size: number) => void
}

export const EMPTY_SNAPSHOT: MenubarSnapshot = {
  project: null,
  counts: { working: 0, waiting: 0, done: 0 },
  notices: []
}

/** Cave's TabNoticeRule.ago. */
export function noticeAgo(since: number, now: number): string {
  const s = Math.max(0, (now - since) / 1000)
  if (s < 60) {
    return 'şimdi'
  }
  if (s < 3600) {
    return `${Math.floor(s / 60)} dk`
  }
  if (s < 86_400) {
    return `${Math.floor(s / 3600)} sa`
  }
  if (s < 172_800) {
    return 'dün'
  }
  return `${Math.floor(s / 86_400)} gün`
}
