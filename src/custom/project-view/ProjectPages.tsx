import React, { useMemo } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { useAppStore } from '@/store/index'
import { cn } from '@/lib/class-names'
import { useTranslate } from '@/i18n/use-translate'
import { AgentIcon } from '@/components/agent/icons/AgentIcon'
import { BrowserFavicon } from '@/components/browser-pane/describe-page/browser-favicon'
import { getBrowserTabLabel } from '@/components/tab-bar/browser-tabs/browser-tab-label'
import { agentTypeToIconAgent } from '../../shared/agent-status/presentation/agent-type-icon-agent'
import type { Tab } from '../../shared/workspace-layout/tab-groups/tab-types'
import type { RowFacts } from '../host-menu/row-facts'
import { useRowFacts } from '../host-menu/use-row-facts'
import { isBrowser, orderedTabs } from './project-view-model'
import { closeProjectTab, openProjectTab } from './project-view-actions'
import { WorktreeRows } from './ProjectHeaderShell'
import { ICON_BOX, ROW_CLASS, RowShell } from './ProjectRowShell'

export function WorktreePages({ worktreeId }: { worktreeId: string }): React.JSX.Element | null {
  const tabs = useAppStore((s) => s.unifiedTabsByWorktree[worktreeId])
  const groups = useAppStore((s) => s.groupsByWorktree[worktreeId])
  const pages = useMemo(() => orderedTabs(tabs, groups, isBrowser), [tabs, groups])
  if (pages.length === 0) {
    return null
  }
  return (
    <WorktreeRows worktreeId={worktreeId}>
      {pages.map((tab) => (
        <PageRow key={tab.id} tab={tab} worktreeId={worktreeId} />
      ))}
    </WorktreeRows>
  )
}

/** A page's trailing mark: the arrow, or the icon of the agent that opened it. */
function PageMark({
  agent,
  openerTabId
}: Pick<RowFacts, 'agent' | 'openerTabId'>): React.JSX.Element {
  if (!agent) {
    return (
      <ArrowUpRight className="size-[13px] shrink-0 text-muted-foreground group-hover/pv-row:hidden" />
    )
  }
  return (
    <span className={cn(ICON_BOX, 'group-hover/pv-row:hidden')} data-agent-page={openerTabId}>
      <AgentIcon agent={agentTypeToIconAgent(agent)} size={12} monochrome />
    </span>
  )
}

function PageRow({ tab, worktreeId }: { tab: Tab; worktreeId: string }): React.JSX.Element | null {
  const t = useTranslate()
  const page = useAppStore((s) =>
    (s.browserTabsByWorktree[worktreeId] ?? []).find((w) => w.id === tab.entityId)
  )
  const front = useAppStore(
    (s) =>
      s.activeWorktreeId === worktreeId &&
      s.activeTabType === 'browser' &&
      s.activeBrowserTabIdByWorktree[worktreeId] === tab.entityId
  )
  const { waiting: unread, agent, openerTabId } = useRowFacts(worktreeId, tab)
  if (!page) {
    return null
  }
  return (
    <RowShell
      label="Sayfayı kapat"
      front={front}
      unread={unread}
      onClose={() => closeProjectTab(worktreeId, tab.id)}
    >
      <div
        role="treeitem"
        className={ROW_CLASS}
        onClick={() => void openProjectTab(worktreeId, tab.id)}
      >
        <span className={ICON_BOX}>
          <BrowserFavicon
            faviconUrl={page.faviconUrl}
            loading={page.loading && !page.loadError}
            className="size-[13px]"
          />
        </span>
        <span
          className={cn(
            'min-w-0 flex-1 truncate',
            unread || front ? 'font-semibold text-foreground' : 'text-foreground/80'
          )}
        >
          {getBrowserTabLabel(page, t)}
        </span>
        <PageMark agent={agent} openerTabId={openerTabId} />
      </div>
    </RowShell>
  )
}
