import React, { useMemo } from 'react'
import type { VirtualItem } from '@tanstack/react-virtual'
import { ArrowUpRight, SquareTerminal, X } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { useAppStore } from '@/store/index'
import { useProjectRowSizeVars } from './project-row-size'
import type { AppState } from '@/store/types'
import { cn } from '@/lib/class-names'
import { useNow } from '@/lib/window-activity/use-now'
import { useTranslate } from '@/i18n/use-translate'
import { useLiveTabLabel } from '@/store/keyed-subscriptions/use-keyed-store-hooks'
import { agentAttentionTurnAt } from '@/attention/agent-attention-acknowledgement'
import { BrowserFavicon } from '@/components/browser-pane/describe-page/browser-favicon'
import { getBrowserTabLabel } from '@/components/tab-bar/browser-tabs/browser-tab-label'
import { CompactAgentRow } from '@/components/sidebar/workspace-card/activity/worktree-card-compact-agent-row'
import { useFocusedAgentPaneKey } from '@/components/sidebar/workspace-card/activity/focused-agent-row-highlight'
import { useWorktreeAgentActivation } from '@/components/sidebar/workspace-card/activity/use-worktree-agent-activation'
import { resolveUnifiedTabLabel } from '../../shared/workspace-layout/tab-groups/tab-title-resolution'
import type { Tab } from '../../shared/workspace-layout/tab-groups/tab-types'
import { parsePaneKey } from '../../shared/workspace-layout/stable-pane-id'
import { chatPaneKey } from '../../shared/agent-session/view/chat-pane-address'
import { isBrowser, isTerminalLike, isUnreadPage, orderedTabs } from './project-view-model'
import { useWorktreeAgentKeys } from './worktree-agent-keys'
import { HANDOFF_ROW, HandoffBranch, isUnopenedHandoff, useHandoffRows } from './HandoffBranch'
import { closeProjectTab, openProjectTab } from './project-view-actions'
import { useAgentRowWithTabLabel } from './agent-row-tab-label'
import { projectCardRepoId } from './project-view-rows'
import { PinnedWorktreeHeader, WorktreeRows, projectGroupIds } from './ProjectHeaderShell'

export { ProjectHeaderIndicators } from './ProjectHeaderIndicators'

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

/** Loose worktrees share one headerless list; each worktree pinned with Orca's Sabitle gets its own.
 * The card sits a step in (ml-3) so its rows read as the project header's children. */
function ProjectCard({ repoId }: { repoId: string }): React.JSX.Element | null {
  useProjectRowSizeVars()
  const loose = useAppStore(useShallow((s) => projectGroupIds(s, repoId).loose))
  const pinned = useAppStore(useShallow((s) => projectGroupIds(s, repoId).pinned))
  const looseActive = useAppStore(
    (s) => s.activeWorktreeId !== null && loose.includes(s.activeWorktreeId)
  )
  const looseHasTabs = useAppStore((s) => hasTab(s, loose, isListed))
  if (!looseHasTabs && pinned.length === 0) {
    return null
  }
  return (
    <div
      className="mb-1 ml-3 mr-1 mt-px flex flex-col gap-px py-0.5 pl-1"
      role="tree"
      data-pv-card=""
    >
      {looseHasTabs ? <Region ids={loose} active={looseActive} /> : null}
      {pinned.map((id) => (
        <PinnedRegion key={id} worktreeId={id} looseActive={looseActive} />
      ))}
    </div>
  )
}

const isListed = (tab: Tab): boolean => isTerminalLike(tab) || isBrowser(tab)

function PinnedRegion({
  worktreeId,
  looseActive
}: {
  worktreeId: string
  looseActive: boolean
}): React.JSX.Element {
  const active = useAppStore((s) => s.activeWorktreeId === worktreeId)
  const ids = useMemo(() => [worktreeId], [worktreeId])
  return (
    <Region
      ids={ids}
      active={active}
      // The rule between groups sits outside any lit box, so it shows only when neither side is lit.
      className={cn(
        'mt-1.5',
        !active && !looseActive && 'rounded-none border-t border-worktree-sidebar-border'
      )}
      header={<PinnedWorktreeHeader worktreeId={worktreeId} />}
      indent
    />
  )
}

/** A worktree group: the active one is lit with Orca's active-worktree surface, rows above pages. */
function Region({
  ids,
  active,
  header,
  indent = false,
  className
}: {
  ids: readonly string[]
  active: boolean
  header?: React.ReactNode
  indent?: boolean
  className?: string
}): React.JSX.Element {
  const hasTerminals = useAppStore((s) => hasTab(s, ids, isTerminalLike))
  const hasPages = useAppStore((s) => hasTab(s, ids, isBrowser))
  return (
    <div
      className={cn('-ml-1 flex flex-col gap-px rounded-[10px] p-1', className)}
      {...(active ? ORCA_ACTIVE_ROW : null)}
    >
      {header}
      <div className={cn('flex flex-col gap-px', indent && 'pl-3.5')}>
        {ids.map((id) => (
          <WorktreeTerminals key={id} worktreeId={id} />
        ))}
        {hasPages ? (
          <div className="flex flex-col gap-px">
            {hasTerminals ? <PagesDivider /> : null}
            {ids.map((id) => (
              <WorktreePages key={id} worktreeId={id} />
            ))}
          </div>
        ) : null}
      </div>
    </div>
  )
}

/** Terminals above, pages below: a dashed rule between them. */
function PagesDivider(): React.JSX.Element {
  return (
    <div
      className="mx-1.5 my-1.5 h-px"
      role="separator"
      style={{
        backgroundImage:
          'repeating-linear-gradient(to right, color-mix(in srgb, var(--foreground) 28%, transparent) 0 4px, transparent 4px 7px)'
      }}
    />
  )
}

/** Hover swaps the row's trailing meta for ×, the tab strip's own close. */
function RowShell({
  label,
  front,
  unread = false,
  handoff = false,
  onClose,
  children
}: {
  label: string
  front: boolean
  /** Cave's unseen dot: something here waits for him (agent done, page opened behind, handoff). */
  unread?: boolean
  /** Opened by orca-devret and not opened by him yet: the title in Cave's "in use" blue. */
  handoff?: boolean
  onClose: () => void
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <div
      className={cn(
        'group/pv-row relative min-w-0 rounded-[6px] [&_.compact-agent-row]:text-[length:var(--pv-row-text,13px)] [&_.compact-agent-row]:rounded-[6px] [&_.compact-agent-row]:px-1.5 [&_.compact-agent-row>.min-w-6]:hidden [&>:first-child]:group-hover/pv-row:pr-7',
        front && FRONT_ROW,
        handoff && HANDOFF_ROW
      )}
    >
      {children}
      {unread && !front ? (
        <span
          aria-label="Okunmamış bildirim"
          className="pointer-events-none absolute right-[4px] top-[4px] size-[6px] rounded-full bg-[#ff5a4f] ring-1 ring-worktree-sidebar"
        />
      ) : null}
      <button
        type="button"
        aria-label={label}
        className="absolute right-[3px] top-1/2 hidden size-[18px] -translate-y-1/2 items-center justify-center rounded text-muted-foreground hover:bg-worktree-sidebar-accent hover:text-foreground group-hover/pv-row:flex"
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

function WorktreeTerminals({ worktreeId }: { worktreeId: string }): React.JSX.Element | null {
  const tabs = useAppStore((s) => s.unifiedTabsByWorktree[worktreeId])
  const groups = useAppStore((s) => s.groupsByWorktree[worktreeId])
  const terminals = useMemo(() => orderedTabs(tabs, groups, isTerminalLike), [tabs, groups])
  const rows = useHandoffRows(terminals)
  const roots = useWorktreeAgentKeys(worktreeId)
  const focusedPaneKey = useFocusedAgentPaneKey(worktreeId)
  const onActivate = useWorktreeAgentActivation(worktreeId)
  const now = useNow(30_000)
  if (terminals.length === 0) {
    return null
  }
  return (
    <WorktreeRows worktreeId={worktreeId}>
      {rows.map(({ tab, depth, last }) => {
        const keys = roots.filter(
          (key) =>
            parsePaneKey(key)?.tabId === tab.entityId ||
            (tab.contentType === 'agent-session' && key === chatPaneKey(tab.entityId))
        )
        return (
          <HandoffBranch key={tab.id} depth={depth} last={last}>
            {keys.length > 0 ? (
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
              <TerminalRow tab={tab} worktreeId={worktreeId} />
            )}
          </HandoffBranch>
        )
      })}
    </WorktreeRows>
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
  const row = useAgentRowWithTabLabel(paneKey, tab)
  const terminalFront = useAppStore(
    (s) => s.activeWorktreeId === worktreeId && s.activeTabType !== 'browser'
  )
  const acknowledgedAt = useAppStore((s) => s.acknowledgedAgentsByPaneKey[paneKey] ?? 0)
  const tabUnread = useAppStore((s) => Boolean(s.unreadTerminalTabs[tab.entityId]))
  if (!row) {
    return <TerminalRow tab={tab} worktreeId={worktreeId} />
  }
  const unvisited = row.rowSource === 'live' && acknowledgedAt < agentAttentionTurnAt(row.entry)
  const handoff = isUnopenedHandoff(tab)
  return (
    <RowShell
      label="Terminali kapat"
      front={focused && terminalFront}
      unread={unvisited || tabUnread || handoff}
      handoff={handoff}
      onClose={() => closeProjectTab(worktreeId, tab.id)}
    >
      <CompactAgentRow
        agent={row}
        showModel={false}
        now={now}
        isUnvisited={unvisited}
        onActivate={onActivate}
        isFocusedPane={false}
        cacheTimerActive={false}
      />
    </RowShell>
  )
}

/** The front row sits on the lit group box, so it takes a stronger wash of the sidebar foreground and bold text. */
const FRONT_ROW =
  'bg-worktree-sidebar-foreground/17 [&_.worktree-agent-row-hover:hover]:bg-transparent [&_.compact-agent-row_.truncate>span:first-child]:font-semibold [&_.compact-agent-row_.truncate>span:first-child]:text-foreground'

/** Orca's active worktree row surface (main.css): the lit group box. */
const ORCA_ACTIVE_ROW = {
  'data-worktree-family-segment': 'primary',
  'data-worktree-family-closed': '',
  'data-worktree-card-v2': ''
}

/** Terminal and page icons share one 13px box so their labels line up. */
const ICON_BOX = 'inline-flex size-[13px] shrink-0 items-center justify-center'

const ROW_CLASS =
  'flex h-[var(--pv-row-h,26px)] min-w-0 cursor-pointer items-center gap-1.5 rounded-[6px] px-1.5 text-[length:var(--pv-row-text,13px)] leading-none text-muted-foreground worktree-agent-row-hover'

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
  const handoff = isUnopenedHandoff(tab)
  return (
    <RowShell
      label="Terminali kapat"
      front={front}
      unread={unread || handoff}
      handoff={handoff}
      onClose={() => closeProjectTab(worktreeId, tab.id)}
    >
      <div
        role="treeitem"
        className={ROW_CLASS}
        onClick={() => void openProjectTab(worktreeId, tab.id)}
      >
        <span className={ICON_BOX}>
          <SquareTerminal className="size-[13px]" />
        </span>
        <span
          className={cn(
            'pv-row-title min-w-0 flex-1 truncate',
            unread || front ? 'font-semibold text-foreground' : 'text-foreground/80'
          )}
        >
          {label}
        </span>
      </div>
    </RowShell>
  )
}

function WorktreePages({ worktreeId }: { worktreeId: string }): React.JSX.Element | null {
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
        <ArrowUpRight className="size-[13px] shrink-0 text-muted-foreground group-hover/pv-row:hidden" />
      </div>
    </RowShell>
  )
}
