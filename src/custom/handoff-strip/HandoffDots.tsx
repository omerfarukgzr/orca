import React from 'react'
import { useAppStore } from '@/store/index'
import { AgentStateDot, agentStateLabel } from '@/components/agent/status/AgentStateDot'
import type { TabBarItem } from '@/components/tab-bar/model/tab-bar-item-model'
import { useTerminalTabActivity } from '@/components/tab-bar/terminal-tabs/use-terminal-tab-activity'
import {
  terminalTabActivityToAgentDotState,
  terminalTabHasUnreadActivity
} from '@/components/tab-bar/terminal-tabs/terminal-tab-activity-status'
import type { TerminalTab } from '../../shared/workspace-layout/terminal-tab-types'
import { handoffDotsOf } from './handoff-strip-items'
import './handoff-strip.css'

function HandoffDot({
  tab,
  onOpen
}: {
  tab: TerminalTab
  onOpen: (id: string) => void
}): React.JSX.Element {
  const { activityStatus, programProgress } = useTerminalTabActivity(tab)
  const unread = useAppStore((s) =>
    terminalTabHasUnreadActivity({
      terminalTabId: tab.id,
      unreadTerminalTabs: s.unreadTerminalTabs,
      unreadAgentCompletionPanes: s.unreadAgentCompletionPanes
    })
  )
  // Unlike a tab, the dot has no name beside it, so a finished or quiet handoff still shows a glyph.
  const state =
    terminalTabActivityToAgentDotState(activityStatus) ??
    (activityStatus === 'done' || unread ? 'done' : 'idle')
  const name = tab.customTitle || tab.title
  return (
    <button
      type="button"
      data-handoff-dot={tab.id}
      aria-label={name}
      className="inline-flex h-6 w-[22px] shrink-0 items-center justify-center rounded-md hover:bg-pill-hover-bg [-webkit-app-region:no-drag]"
      onClick={() => onOpen(tab.id)}
    >
      <AgentStateDot
        state={state}
        size="md"
        progress={programProgress}
        unread={unread}
        title={`${name} · ${agentStateLabel(state)}`}
      />
    </button>
  )
}

/** Tab strip hook: the followed handoffs riding on `item`, as status dots right after it. */
export function handoffDotsAfter(item: TabBarItem, onOpen: (id: string) => void): React.ReactNode {
  const dots = handoffDotsOf(item)
  if (!dots?.length) {
    return null
  }
  return (
    <span key={`handoff-dots-${item.id}`} data-handoff-dots="" className="flex h-full items-center">
      {dots.map((dot) =>
        dot.type === 'terminal' ? <HandoffDot key={dot.id} tab={dot.data} onOpen={onOpen} /> : null
      )}
    </span>
  )
}
