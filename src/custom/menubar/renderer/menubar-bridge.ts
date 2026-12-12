// Cave's menu bar panel content from Orca's own renderer state; main reads it with executeJavaScript.
import { useAppStore } from '@/store/index'
import { getAppLiveTabTitleStore } from '@/store/keyed-subscriptions/live-tab-title-store'
import type { AppState } from '@/store/types'
import type { Tab } from '../../../shared/workspace-layout/tab-groups/tab-types'
import type { AgentStatusEntry } from '../../../shared/agent-status/contracts/agent-status-types'
import { getRepoIdFromWorktreeId } from '../../../shared/worktree/id'
import { isStructuredTab } from '../../../shared/agent-session/view/structured-agent-session-tab'
import { workspaceLiveMarkerTabIds } from '@/store/slices/workspace-attention/workspace-live-markers'
import { openProjectTab } from '../../project-view/project-view-actions'
import {
  MENUBAR_BRIDGE_KEY,
  type MenubarBridge,
  type MenubarNotice,
  type MenubarSnapshot
} from '../menubar-snapshot'

// When each marker was first seen, like Cave's TabNoticeRule.stamp; a restart starts the clock again.
const since = new Map<string, number>()

function projectName(state: AppState, worktreeId: string): string {
  const repoId = getRepoIdFromWorktreeId(worktreeId)
  return (
    state.repos.find((repo) => repo.id === repoId)?.displayName ??
    state.getKnownWorktreeById(worktreeId)?.displayName ??
    ''
  )
}

function findTab(state: AppState, key: string): Tab | null {
  for (const tabs of Object.values(state.unifiedTabsByWorktree)) {
    const tab = tabs?.find((t) => t.id === key || t.entityId === key)
    if (tab) {
      return tab
    }
  }
  return null
}

function agentOf(state: AppState, tab: Tab): AgentStatusEntry | null {
  let best: AgentStatusEntry | null = null
  for (const entry of state.agentStatusByPaneKey.values()) {
    const owned = entry.tabId === tab.entityId || entry.paneKey.startsWith(`${tab.entityId}:`)
    if (owned && (!best || entry.updatedAt > best.updatedAt)) {
      best = entry
    }
  }
  return best
}

type NoticeState = MenubarNotice['state']

function stateOf(entry: AgentStatusEntry | null): NoticeState {
  if (!entry) {
    return null
  }
  if (entry.state === 'blocked' || entry.state === 'waiting') {
    return 'waiting'
  }
  return entry.state
}

function lineOf(reason: unknown, entry: AgentStatusEntry | null): string {
  if (reason === 'manual-mark-unread') {
    return 'Sonra dönmek için işaretlendi'
  }
  const message = entry?.lastAssistantMessage?.trim().split('\n')[0]
  if (message) {
    return message
  }
  if (entry) {
    const agent = entry.agentType === 'claude' || !entry.agentType ? 'Claude' : entry.agentType
    return stateOf(entry) === 'waiting'
      ? `${agent} senden cevap bekliyor.`
      : `${agent} işini bitirdi.`
  }
  return 'Terminal bildirim gönderdi.'
}

/** Every live tab Orca marks unread: bell/manual markers and agent completions (Cave lists each tab). */
function markedTabs(state: AppState): { key: string; reason: unknown }[] {
  const out: { key: string; reason: unknown }[] = []
  const worktreeIds = new Set([
    ...Object.keys(state.tabsByWorktree ?? {}),
    ...Object.keys(state.unifiedTabsByWorktree)
  ])
  for (const worktreeId of worktreeIds) {
    for (const key of workspaceLiveMarkerTabIds(state, worktreeId)) {
      out.push({ key, reason: state.unreadTerminalTabs[key] })
    }
  }
  return out
}

export function readMenubarSnapshot(state: AppState = useAppStore.getState()): MenubarSnapshot {
  const now = Date.now()
  const titles = getAppLiveTabTitleStore()
  const notices: MenubarNotice[] = []
  const marked = markedTabs(state)
  for (const { key, reason } of marked) {
    const tab = findTab(state, key)
    if (!tab) {
      continue
    }
    if (!since.has(key)) {
      since.set(key, now)
    }
    const entry = agentOf(state, tab)
    notices.push({
      key,
      worktreeId: tab.worktreeId,
      tabId: tab.id,
      project: projectName(state, tab.worktreeId),
      tab: titles?.tabLabels.get(tab.id) ?? tab.label,
      line: lineOf(reason, entry),
      state: stateOf(entry),
      since: since.get(key) ?? now
    })
  }
  const markedKeys = new Set(marked.map((m) => m.key))
  for (const key of since.keys()) {
    if (!markedKeys.has(key)) {
      since.delete(key)
    }
  }
  const liveTabs = new Set(
    Object.values(state.unifiedTabsByWorktree).flatMap((tabs) =>
      (tabs ?? []).map((t) => t.entityId)
    )
  )
  const counts = { working: 0, waiting: 0, done: 0 }
  for (const entry of state.agentStatusByPaneKey.values()) {
    const tabId = entry.tabId ?? entry.paneKey.split(':')[0]
    const s = stateOf(entry)
    if (s && liveTabs.has(tabId)) {
      counts[s] += 1
    }
  }
  const active = state.activeWorktreeId
  return {
    project: active ? projectName(state, active) || null : null,
    counts,
    notices: notices.sort((a, b) => b.since - a.since)
  }
}

function clear(notice: Pick<MenubarNotice, 'worktreeId' | 'tabId'>): void {
  const state = useAppStore.getState()
  const tab = state.unifiedTabsByWorktree[notice.worktreeId]?.find((t) => t.id === notice.tabId)
  // Same targets Orca's on-screen read builds: a terminal by its terminal id, a chat by its session.
  const target =
    tab && isStructuredTab(tab)
      ? { worktreeId: notice.worktreeId, tabId: tab.id, sessionId: tab.entityId }
      : { worktreeId: notice.worktreeId, tabId: tab?.entityId ?? notice.tabId }
  state.readOnScreenAttention(
    { workspaceIds: [notice.worktreeId], targets: [target] },
    { screenArrived: false, markersRead: true }
  )
}

const bridge: MenubarBridge = {
  snapshot: () => readMenubarSnapshot(),
  open: (worktreeId, tabId) => void openProjectTab(worktreeId, tabId),
  clear: (worktreeId, tabId) => clear({ worktreeId, tabId }),
  clearAll: () => {
    for (const notice of readMenubarSnapshot().notices) {
      clear(notice)
    }
  },
  setTerminalFontSize: (size) =>
    void useAppStore.getState().updateSettings({ terminalFontSize: size })
}

if (typeof window !== 'undefined') {
  Reflect.set(window, MENUBAR_BRIDGE_KEY, bridge)
}
