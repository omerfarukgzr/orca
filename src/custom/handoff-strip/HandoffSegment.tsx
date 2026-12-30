import React from 'react'
import { ChevronDown } from 'lucide-react'
import { useAppStore } from '@/store/index'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { AgentStateDot } from '@/components/agent/status/AgentStateDot'
import { agentStateLabel } from '@/lib/agent-status/presentation/agent-state-label'
import { useTerminalTabActivity } from '@/components/tab-bar/terminal-tabs/use-terminal-tab-activity'
import {
  terminalTabActivityToAgentDotState,
  terminalTabHasUnreadActivity
} from '@/components/tab-bar/terminal-tabs/terminal-tab-activity-status'
import type { TerminalTab } from '../../shared/workspace-layout/terminal-tab-types'
import { tabWaitsForAnswer } from '../handoff-links/handoff-attention'
import { TabSpeakingMark } from '../speaking-tab/SpeakingMark'
import { useHandoffRole, type HandoffCapsule } from './handoff-strip-items'
import './handoff-strip.css'

function MemberRow({ tab }: { tab: TerminalTab }): React.JSX.Element {
  const { activityStatus, programProgress } = useTerminalTabActivity(tab)
  const unread = useAppStore((s) =>
    terminalTabHasUnreadActivity({
      terminalTabId: tab.id,
      unreadTerminalTabs: s.unreadTerminalTabs,
      unreadAgentCompletionPanes: s.unreadAgentCompletionPanes
    })
  )
  const state =
    terminalTabActivityToAgentDotState(activityStatus) ??
    (activityStatus === 'done' || unread ? 'done' : 'idle')
  const name = tab.customTitle || tab.title
  return (
    <>
      <AgentStateDot
        state={state}
        size="md"
        progress={programProgress}
        unread={unread}
        title={`${name} · ${agentStateLabel(state)}`}
      />
      <span className="truncate">{name}</span>
      <TabSpeakingMark tabId={tab.id} />
    </>
  )
}

// The tab around the segment activates, drags and renames on these; the menu's own events bubble here too.
const keepFromTab = {
  onPointerDown: (e: React.PointerEvent) => e.stopPropagation(),
  onMouseDown: (e: React.MouseEvent) => e.stopPropagation(),
  onClick: (e: React.MouseEvent) => e.stopPropagation(),
  onDoubleClick: (e: React.MouseEvent) => e.stopPropagation(),
  onKeyDown: (e: React.KeyboardEvent) => e.stopPropagation()
}

/** The number of handoffs; the list drops down, so the strip never widens. */
function Segment({
  capsule,
  activeId,
  onActivate
}: {
  capsule: HandoffCapsule
  activeId: string | undefined
  onActivate: (tabId: string) => void
}): React.JSX.Element {
  const { members } = capsule
  const waiting = useAppStore((s) => members.some((tab) => tabWaitsForAnswer(s, tab.id)))
  return (
    <span data-handoff-segment="" className="mr-0.5 flex shrink-0 items-center" {...keepFromTab}>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            data-handoff-toggle=""
            data-handoff-attention={waiting ? '' : undefined}
            aria-label={`${members.length} devir`}
            className="flex h-4 items-center gap-px rounded-sm px-0.5 tabular-nums text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            {members.length}
            <ChevronDown className="size-3" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="max-w-[20rem]" data-handoff-list="">
          {members.map((tab) => (
            <DropdownMenuItem
              key={tab.id}
              data-handoff-item=""
              aria-current={tab.id === activeId ? 'true' : undefined}
              className={tab.id === activeId ? 'font-semibold' : undefined}
              onSelect={() => onActivate(tab.id)}
            >
              <MemberRow tab={tab} />
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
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
