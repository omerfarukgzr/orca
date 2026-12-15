import React, { useSyncExternalStore } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useAppStore } from '@/store/index'
import { AgentStateDot, agentStateLabel } from '@/components/agent/status/AgentStateDot'
import { useTerminalTabActivity } from '@/components/tab-bar/terminal-tabs/use-terminal-tab-activity'
import {
  terminalTabActivityToAgentDotState,
  terminalTabHasUnreadActivity
} from '@/components/tab-bar/terminal-tabs/terminal-tab-activity-status'
import type { TerminalTab } from '../../shared/workspace-layout/terminal-tab-types'
import { useHandoffRole, type HandoffCapsule } from './handoff-strip-items'
import './handoff-strip.css'

/** Icons shown while the list is closed; the count always gives the total. */
const MAX_CLOSED_DOTS = 3

// Open lists, by opener id: kept outside the tab so a re-mounted tab row keeps its list open.
const openLists = new Set<string>()
const listListeners = new Set<() => void>()

function toggleList(openerId: string, open: boolean): void {
  if (open) {
    openLists.add(openerId)
  } else {
    openLists.delete(openerId)
  }
  for (const listener of listListeners) {
    listener()
  }
}

function subscribeList(listener: () => void): () => void {
  listListeners.add(listener)
  return () => listListeners.delete(listener)
}

function useListOpen(openerId: string): boolean {
  // Read inside the snapshot, for the same React Compiler reason as useHandoffRole.
  return useSyncExternalStore(subscribeList, () => openLists.has(openerId))
}

const ATTENTION = new Set(['waiting', 'blocked', 'permission'])

function MemberDot({ tab, label }: { tab: TerminalTab; label?: boolean }): React.JSX.Element {
  const { activityStatus, programProgress } = useTerminalTabActivity(tab)
  const unread = useAppStore((s) =>
    terminalTabHasUnreadActivity({
      terminalTabId: tab.id,
      unreadTerminalTabs: s.unreadTerminalTabs,
      unreadAgentCompletionPanes: s.unreadAgentCompletionPanes
    })
  )
  // No name beside a closed-list dot, so a finished or quiet handoff still shows a glyph.
  const state =
    terminalTabActivityToAgentDotState(activityStatus) ??
    (activityStatus === 'done' || unread ? 'done' : 'idle')
  const name = tab.customTitle || tab.title
  return (
    <span
      data-handoff-member={tab.id}
      data-handoff-attention={ATTENTION.has(state) ? '' : undefined}
      className="inline-flex min-w-0 items-center gap-1"
    >
      <AgentStateDot
        state={state}
        size="md"
        progress={programProgress}
        unread={unread}
        title={`${name} · ${agentStateLabel(state)}`}
      />
      {label ? <span className="max-w-[7rem] truncate">{name}</span> : null}
    </span>
  )
}

// The tab under the segment activates on pointer-up and drags on pointer-down: keep both to the tab itself.
const keepFromTab = {
  onPointerDown: (e: React.PointerEvent) => e.stopPropagation(),
  onMouseDown: (e: React.MouseEvent) => e.stopPropagation(),
  onDoubleClick: (e: React.MouseEvent) => e.stopPropagation()
}

function Segment({
  capsule,
  activeId,
  onActivate
}: {
  capsule: HandoffCapsule
  activeId: string | undefined
  onActivate: (tabId: string) => void
}): React.JSX.Element {
  // An open handoff keeps the list out, so the row it belongs to stays visible.
  const listOpen = useListOpen(capsule.openerId)
  const open = listOpen || activeId !== undefined
  const { members } = capsule
  return (
    <span data-handoff-segment={open ? 'open' : 'closed'} className="flex items-center">
      <span aria-hidden data-handoff-divider="" />
      {open ? (
        <span className="flex min-w-0 items-center gap-0.5 rounded-md px-0.5">
          {members.map((tab) => (
            <button
              key={tab.id}
              type="button"
              data-handoff-item=""
              data-handoff-current={tab.id === activeId ? '' : undefined}
              aria-current={tab.id === activeId ? 'true' : undefined}
              className="flex min-w-0 items-center rounded-sm px-1.5 py-0.5"
              {...keepFromTab}
              onClick={(e) => {
                e.stopPropagation()
                onActivate(tab.id)
              }}
            >
              <MemberDot tab={tab} label />
            </button>
          ))}
          {activeId === undefined ? (
            <button
              type="button"
              data-handoff-toggle=""
              aria-label="Devirleri gizle"
              className="flex size-5 items-center justify-center rounded-sm"
              {...keepFromTab}
              onClick={(e) => {
                e.stopPropagation()
                toggleList(capsule.openerId, false)
              }}
            >
              <ChevronLeft className="size-3.5" />
            </button>
          ) : null}
        </span>
      ) : (
        <button
          type="button"
          data-handoff-toggle=""
          aria-label={`${members.length} devir`}
          className="flex items-center gap-1 rounded-md px-1.5 py-0.5"
          {...keepFromTab}
          onClick={(e) => {
            e.stopPropagation()
            toggleList(capsule.openerId, true)
          }}
        >
          {members.map((tab, index) => (
            <span key={tab.id} className={index < MAX_CLOSED_DOTS ? 'contents' : 'hidden'}>
              <MemberDot tab={tab} />
            </span>
          ))}
          <span data-handoff-count="" className="tabular-nums">
            {members.length}
          </span>
          <ChevronRight className="size-3.5" />
        </button>
      )}
    </span>
  )
}

/** Inside a terminal tab, before its close button: the capsule's handoff segment. */
export function HandoffTabSlot({
  tabId,
  onActivate
}: {
  tabId: string
  onActivate: (tabId: string) => void
}): React.ReactNode {
  const role = useHandoffRole(tabId)
  if (!role) {
    return null
  }
  return <Segment capsule={role.capsule} activeId={role.activeId} onActivate={onActivate} />
}

/** Tab root attribute: "holder" while one of its handoffs is open, so the capsule reads as the active tab. */
export function useHandoffTabRole(tabId: string): string | undefined {
  const role = useHandoffRole(tabId)
  return role ? (role.activeId ? 'holder' : 'opener') : undefined
}
