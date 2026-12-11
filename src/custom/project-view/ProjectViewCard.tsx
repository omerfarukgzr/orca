import React, { useCallback, useMemo } from 'react'
import type { VirtualItem } from '@tanstack/react-virtual'
import { SquareTerminal, X } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { useAppStore } from '@/store/index'
import type { AppState } from '@/store/types'
import { cn } from '@/lib/class-names'
import { useNow } from '@/lib/window-activity/use-now'
import { useTranslate } from '@/i18n/use-translate'
import { useLiveTabLabel } from '@/store/keyed-subscriptions/use-keyed-store-hooks'
import { agentAttentionTurnAt } from '@/attention/agent-attention-acknowledgement'
import { BrowserFavicon } from '@/components/browser-pane/describe-page/browser-favicon'
import { getBrowserTabLabel } from '@/components/tab-bar/browser-tabs/browser-tab-label'
import { CompactAgentRow } from '@/components/sidebar/workspace-card/activity/worktree-card-compact-agent-row'
import {
  useAgentPresentation,
  useWorktreeAgentRow
} from '@/components/sidebar/workspace-card/activity/useWorktreeAgentRows'
import { useFocusedAgentPaneKey } from '@/components/sidebar/workspace-card/activity/focused-agent-row-highlight'
import { useWorktreeAgentActivation } from '@/components/sidebar/workspace-card/activity/use-worktree-agent-activation'
import { resolveUnifiedTabLabel } from '../../shared/workspace-layout/tab-groups/tab-title-resolution'
import type { Tab } from '../../shared/workspace-layout/tab-groups/tab-types'
import { parsePaneKey } from '../../shared/workspace-layout/stable-pane-id'
import { chatPaneKey } from '../../shared/agent-session/view/chat-pane-address'
import { isProjectViewEnabled, isTerminalLike, orderedTabs } from './project-view-model'
import { closeProjectTab, openProjectTab } from './project-view-actions'
import { projectCardRepoId, useProjectFolded } from './project-view-rows'
import { RepoScanUnavailableIndicator } from '@/components/sidebar/worktree-list/rows/RepoScanUnavailableIndicator'
import type { Repo } from '../../shared/repository/repo-types'

const SESSION_START = Date.now()
const isBrowser = (tab: Tab): boolean => tab.contentType === 'browser'

/** A page an agent opened behind stays unread until it is first shown. */
const isUnreadPage = (tab: Tab): boolean => tab.createdAt > SESSION_START && !tab.lastFocusedAt

/** The project's workspaces, main first; side worktrees only add their tabs to the same card. */
function projectWorktreeIds(state: AppState, repoId: string): string[] {
  const worktrees = (state.worktreesByRepo[repoId] ?? []).filter((w) => !w.isArchived)
  return [...worktrees]
    .sort((a, b) => Number(b.isMainWorktree) - Number(a.isMainWorktree))
    .map((w) => w.id)
}

const hasTab = (state: AppState, ids: readonly string[], keep: (tab: Tab) => boolean): boolean =>
  ids.some((id) => (state.unifiedTabsByWorktree[id] ?? []).some(keep))

/** Virtual-row dispatch hook: a folded project row draws its card in the row's measured slot. */
export function renderProjectCardRow(
  row: object,
  vItem: VirtualItem,
  measure: (element: HTMLDivElement | null) => void
): React.JSX.Element | null {
  const repoId = projectCardRepoId(row)
  if (!repoId) {
    return null
  }
  return (
    <div
      key={vItem.key}
      role="presentation"
      data-worktree-virtual-row
      data-worktree-virtual-row-key={String(vItem.key)}
      data-worktree-virtual-row-start={vItem.start}
      data-index={vItem.index}
      ref={measure}
      className="absolute left-0 right-0 top-0"
      style={{ transform: `translateY(${vItem.start}px)` }}
    >
      <ProjectCard repoId={repoId} />
    </div>
  )
}

function ProjectCard({ repoId }: { repoId: string }): React.JSX.Element | null {
  const worktreeIds = useAppStore(useShallow((s) => projectWorktreeIds(s, repoId)))
  const active = useAppStore(
    (s) => s.activeWorktreeId !== null && worktreeIds.includes(s.activeWorktreeId)
  )
  const hasTerminals = useAppStore((s) => hasTab(s, worktreeIds, isTerminalLike))
  const hasPages = useAppStore((s) => hasTab(s, worktreeIds, isBrowser))
  if (!hasTerminals && !hasPages) {
    return null
  }
  return (
    <div
      className={cn(
        'mb-1 ml-1 mr-1 mt-px flex flex-col gap-px rounded-lg py-1 pl-2 pr-1',
        active && 'bg-worktree-sidebar-accent/40'
      )}
      role="tree"
    >
      {worktreeIds.map((id) => (
        <WorktreeTerminals key={id} worktreeId={id} />
      ))}
      {hasPages ? (
        <div
          className={cn(
            'flex flex-col gap-px',
            hasTerminals && 'mt-1 border-t border-worktree-sidebar-border pt-1'
          )}
        >
          {worktreeIds.map((id) => (
            <WorktreePages key={id} worktreeId={id} />
          ))}
        </div>
      ) : null}
    </div>
  )
}

/** Hover swaps the row's trailing meta for ×, the tab strip's own close. */
function RowShell({
  label,
  onClose,
  children
}: {
  label: string
  onClose: () => void
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <div className="group/pv-row relative min-w-0 [&_.compact-agent-row>.min-w-6]:hidden [&>:first-child]:group-hover/pv-row:pr-6">
      {children}
      <button
        type="button"
        aria-label={label}
        className="absolute right-0.5 top-1/2 hidden size-[18px] -translate-y-1/2 items-center justify-center rounded text-muted-foreground hover:bg-worktree-sidebar-accent hover:text-foreground group-hover/pv-row:flex"
        onClick={(e) => {
          e.stopPropagation()
          onClose()
        }}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <X className="size-3" />
      </button>
    </div>
  )
}

function WorktreeTerminals({ worktreeId }: { worktreeId: string }): React.JSX.Element {
  const tabs = useAppStore((s) => s.unifiedTabsByWorktree[worktreeId])
  const groups = useAppStore((s) => s.groupsByWorktree[worktreeId])
  const terminals = useMemo(() => orderedTabs(tabs, groups, isTerminalLike), [tabs, groups])
  const roots = useAgentPresentation(
    `roots\0${worktreeId}`,
    useCallback((p) => p.display.roots(worktreeId), [worktreeId])
  )
  const focusedPaneKey = useFocusedAgentPaneKey(worktreeId)
  const onActivate = useWorktreeAgentActivation(worktreeId)
  const now = useNow(30_000)
  return (
    <>
      {terminals.map((tab) => {
        const keys = roots.filter(
          (key) =>
            parsePaneKey(key)?.tabId === tab.entityId ||
            (tab.contentType === 'agent-session' && key === chatPaneKey(tab.entityId))
        )
        return keys.length > 0 ? (
          keys.map((key) => (
            <AgentRow
              key={key}
              paneKey={key}
              tab={tab}
              worktreeId={worktreeId}
              focused={key === focusedPaneKey}
              onActivate={onActivate}
              now={now}
            />
          ))
        ) : (
          <TerminalRow key={tab.id} tab={tab} worktreeId={worktreeId} />
        )
      })}
    </>
  )
}

function AgentRow({
  paneKey,
  tab,
  worktreeId,
  focused,
  onActivate,
  now
}: {
  paneKey: string
  tab: Tab
  worktreeId: string
  focused: boolean
  onActivate: (tabId: string, paneKey: string) => void
  now: number
}): React.JSX.Element | null {
  const row = useWorktreeAgentRow(paneKey)
  const acknowledgedAt = useAppStore((s) => s.acknowledgedAgentsByPaneKey[paneKey] ?? 0)
  if (!row) {
    return <TerminalRow tab={tab} worktreeId={worktreeId} />
  }
  return (
    <RowShell label="Terminali kapat" onClose={() => closeProjectTab(worktreeId, tab.id)}>
      <CompactAgentRow
        agent={row}
        showModel={false}
        now={now}
        isUnvisited={row.rowSource === 'live' && acknowledgedAt < agentAttentionTurnAt(row.entry)}
        onActivate={onActivate}
        isFocusedPane={focused}
        cacheTimerActive={false}
      />
    </RowShell>
  )
}

const ROW_CLASS =
  'flex h-6 min-w-0 cursor-pointer items-center gap-1 rounded-sm px-1 text-[11px] leading-none text-muted-foreground worktree-agent-row-hover'

function TerminalRow({ tab, worktreeId }: { tab: Tab; worktreeId: string }): React.JSX.Element {
  const generatedTitles = useAppStore((s) => s.settings?.tabAutoGenerateTitle === true)
  const label = useLiveTabLabel(tab.id, resolveUnifiedTabLabel(tab, generatedTitles, 'Terminal'))
  const unread = useAppStore((s) => Boolean(s.unreadTerminalTabs[tab.entityId]))
  const front = useAppStore(
    (s) =>
      s.activeWorktreeId === worktreeId &&
      s.activeTabType === tab.contentType &&
      (tab.contentType === 'terminal'
        ? s.activeTabId === tab.entityId
        : s.activeGroupIdByWorktree[worktreeId] === tab.groupId)
  )
  return (
    <RowShell label="Terminali kapat" onClose={() => closeProjectTab(worktreeId, tab.id)}>
      <div
        role="treeitem"
        className={cn(ROW_CLASS, front && 'bg-worktree-sidebar-accent')}
        onClick={() => void openProjectTab(worktreeId, tab.id)}
      >
        <span className="inline-flex size-3 shrink-0 items-center justify-center">
          <SquareTerminal className="size-3" />
        </span>
        <span
          className={cn(
            'min-w-0 flex-1 truncate',
            unread ? 'font-semibold text-foreground' : 'text-foreground/80',
            front && 'text-foreground'
          )}
        >
          {label}
        </span>
      </div>
    </RowShell>
  )
}

function WorktreePages({ worktreeId }: { worktreeId: string }): React.JSX.Element {
  const tabs = useAppStore((s) => s.unifiedTabsByWorktree[worktreeId])
  const groups = useAppStore((s) => s.groupsByWorktree[worktreeId])
  const pages = useMemo(() => orderedTabs(tabs, groups, isBrowser), [tabs, groups])
  return (
    <>
      {pages.map((tab) => (
        <PageRow key={tab.id} tab={tab} worktreeId={worktreeId} />
      ))}
    </>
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
  if (!page) {
    return null
  }
  const unread = isUnreadPage(tab)
  return (
    <RowShell label="Sayfayı kapat" onClose={() => closeProjectTab(worktreeId, tab.id)}>
      <div
        role="treeitem"
        className={cn(ROW_CLASS, 'gap-1.5', front && 'bg-worktree-sidebar-accent')}
        onClick={() => void openProjectTab(worktreeId, tab.id)}
      >
        <BrowserFavicon
          faviconUrl={page.faviconUrl}
          loading={page.loading && !page.loadError}
          className="size-3.5"
        />
        <span
          className={cn(
            'min-w-0 flex-1 truncate',
            unread ? 'font-semibold text-foreground' : 'text-foreground/80',
            front && 'text-foreground'
          )}
        >
          {getBrowserTabLabel(page, t)}
        </span>
      </div>
    </RowShell>
  )
}

/** SectionHeader hook: Orca's own repo indicator, then the unread dot a folded project carries. */
export function ProjectHeaderIndicators({ repo }: { repo: Repo }): React.JSX.Element {
  const enabled = useAppStore((s) => isProjectViewEnabled(s.settings))
  return (
    <>
      <RepoScanUnavailableIndicator repo={repo} />
      {enabled ? <FoldedProjectUnread repoId={repo.id} /> : null}
    </>
  )
}

function FoldedProjectUnread({ repoId }: { repoId: string }): React.JSX.Element | null {
  const folded = useProjectFolded(repoId)
  const unread = useAppStore((s) => {
    const ids = projectWorktreeIds(s, repoId)
    const worktrees = s.worktreesByRepo[repoId] ?? []
    return (
      worktrees.some((w) => ids.includes(w.id) && w.isUnread) ||
      ids.some((id) =>
        (s.unifiedTabsByWorktree[id] ?? []).some(
          (tab) =>
            (tab.contentType === 'terminal' && s.unreadTerminalTabs[tab.entityId]) ||
            (isBrowser(tab) && isUnreadPage(tab))
        )
      )
    )
  })
  return folded && unread ? (
    <span aria-label="Okunmamış" className="size-1.5 shrink-0 rounded-full bg-unread" />
  ) : null
}
