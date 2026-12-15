import React, { useMemo } from 'react'
import type { VirtualItem } from '@tanstack/react-virtual'
import { SquareTerminal } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { useAppStore } from '@/store/index'
import { useProjectRowSizeVars } from './project-row-size'
import type { AppState } from '@/store/types'
import { cn } from '@/lib/class-names'
import { useNow } from '@/lib/window-activity/use-now'
import { useLiveTabLabel } from '@/store/keyed-subscriptions/use-keyed-store-hooks'
import { agentAttentionTurnAt } from '@/attention/agent-attention-acknowledgement'
import { CompactAgentRow } from '@/components/sidebar/workspace-card/activity/worktree-card-compact-agent-row'
import { resolveUnifiedTabLabel } from '../../shared/workspace-layout/tab-groups/tab-title-resolution'
import type { Tab } from '../../shared/workspace-layout/tab-groups/tab-types'
import { isBrowser, isTerminalLike } from './project-view-model'
import { HandoffBranch, isUnopenedHandoff } from './HandoffBranch'
import { useRegionHandoffRows, useTabAgentRows } from './region-handoff-rows'
import { WorktreePages } from './ProjectPages'
import { ICON_BOX, ROW_CLASS, RowShell } from './ProjectRowShell'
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
        <RegionTerminals ids={ids} />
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

function RegionTerminals({ ids }: { ids: readonly string[] }): React.JSX.Element | null {
  const { rows, owner } = useRegionHandoffRows(ids)
  const now = useNow(30_000)
  if (rows.length === 0) {
    return null
  }
  return (
    <div className="flex flex-col gap-px">
      {rows.map(({ tab, depth, last }) => {
        const worktreeId = owner.get(tab)
        return worktreeId ? (
          <HandoffBranch key={tab.id} depth={depth} last={last}>
            <WorktreeRows worktreeId={worktreeId}>
              <TerminalTabRows tab={tab} worktreeId={worktreeId} now={now} />
            </WorktreeRows>
          </HandoffBranch>
        ) : null
      })}
    </div>
  )
}

function TerminalTabRows({
  tab,
  worktreeId,
  now
}: {
  tab: Tab
  worktreeId: string
  now: number
}): React.JSX.Element {
  const { keys, focusedPaneKey, onActivate } = useTabAgentRows(tab, worktreeId)
  if (keys.length === 0) {
    return <TerminalRow tab={tab} worktreeId={worktreeId} />
  }
  return (
    <>
      {keys.map((key) => (
        <AgentRow
          key={key}
          paneKey={key}
          tab={tab}
          worktreeId={worktreeId}
          focused={key === focusedPaneKey}
          onActivate={onActivate}
          now={now}
        />
      ))}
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

/** Orca's active worktree row surface (main.css): the lit group box. */
const ORCA_ACTIVE_ROW = {
  'data-worktree-family-segment': 'primary',
  'data-worktree-family-closed': '',
  'data-worktree-card-v2': ''
}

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
