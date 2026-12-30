import React from 'react'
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
import { isBrowser, isTerminalLike, pagesInFront } from './project-view-model'
import { useRowFacts } from '../host-menu/use-row-facts'
import type { HandoffFold } from './HandoffFoldToggle'
import { useRegionTerminals, useTabAgentRows } from './region-handoff-rows'
import { useRegionSpeaker, type RegionSpeaker } from '../speaking-tab/region-speaker'
import { speaksInPane } from '../speaking-tab/speaking-live'
import { RowSpeaksProvider, SpeakingMark } from '../speaking-tab/SpeakingMark'
import { RegionPages } from './ProjectPages'
import { RegionRows } from './RegionRows'
import { ICON_BOX, ROW_CLASS, RowShell } from './ProjectRowShell'
import { closeProjectTab, openProjectTab } from './project-view-actions'
import { useAgentRowWithTabLabel } from './agent-row-tab-label'
import { projectCardRepoId } from './project-view-rows'
import { projectWorktreeIds } from './project-groups'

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

/** The project's worktrees share one headerless list. The active project's card carries on the header's
 * surface (project-view-region.css). */
function ProjectCard({ repoId }: { repoId: string }): React.JSX.Element | null {
  useProjectRowSizeVars()
  const ids = useAppStore(useShallow((s) => projectWorktreeIds(s, repoId)))
  const active = useAppStore((s) => s.activeWorktreeId !== null && ids.includes(s.activeWorktreeId))
  const pagesFront = useAppStore((s) => pagesInFront(s, ids))
  const tabCount = useAppStore((s) => countTabs(s, ids))
  if (tabCount === 0) {
    return null
  }
  return (
    <div
      role="tree"
      data-pv-card=""
      data-pv-active={active ? '' : undefined}
      data-pv-front={pagesFront ? 'pages' : undefined}
      // With one row the surface already says which one is front.
      data-pv-single={tabCount === 1 ? '' : undefined}
    >
      <Region ids={ids} />
    </div>
  )
}

const isListed = (tab: Tab): boolean => isTerminalLike(tab) || isBrowser(tab)

const countTabs = (state: AppState, ids: readonly string[]): number =>
  ids.reduce((sum, id) => sum + (state.unifiedTabsByWorktree[id] ?? []).filter(isListed).length, 0)

/** The project's rows, terminals above pages. */
function Region({ ids }: { ids: readonly string[] }): React.JSX.Element {
  const hasTerminals = useAppStore((s) => hasTab(s, ids, isTerminalLike))
  const hasPages = useAppStore((s) => hasTab(s, ids, isBrowser))
  return (
    <div className="flex flex-col gap-px">
      <RegionTerminals ids={ids} />
      {hasPages ? (
        <div data-pv-pages={hasTerminals ? 'below' : ''}>
          <RegionPages ids={ids} />
        </div>
      ) : null}
    </div>
  )
}

function RegionTerminals({ ids }: { ids: readonly string[] }): React.JSX.Element | null {
  const layout = useRegionTerminals(ids)
  const speaker = useRegionSpeaker(layout)
  const now = useNow(30_000)
  if (layout.sections.length === 0) {
    return null
  }
  return (
    <RegionRows
      layout={layout}
      speakingBundle={speaker?.bundleId}
      renderRow={({ tab, handoffs, folded }) => (
        <TerminalTabRows
          tab={tab}
          worktreeId={tab.worktreeId}
          now={now}
          fold={handoffs > 0 ? { openerId: tab.entityId, handoffs, folded } : undefined}
          speaker={speaker?.tab === tab ? speaker : undefined}
        />
      )}
    />
  )
}

function TerminalTabRows({
  tab,
  worktreeId,
  now,
  fold,
  speaker
}: {
  tab: Tab
  worktreeId: string
  now: number
  fold: HandoffFold | undefined
  /** Set on the tab being read aloud, or on the one it is folded under. */
  speaker: RegionSpeaker | undefined
}): React.JSX.Element {
  const { keys, focusedPaneKey, onActivate } = useTabAgentRows(tab, worktreeId)
  if (keys.length === 0) {
    return (
      <TerminalRow tab={tab} worktreeId={worktreeId} fold={fold} speaks={speaker !== undefined} />
    )
  }
  // A folded handoff's pane is not among them: the last row holds the fold.
  const speakingKey =
    speaker && (keys.find((key) => speaksInPane(speaker.spot, key)) ?? keys.at(-1))
  return (
    <>
      {keys.map((key, i) => (
        <AgentRow
          key={key}
          paneKey={key}
          tab={tab}
          worktreeId={worktreeId}
          focused={key === focusedPaneKey}
          onActivate={onActivate}
          now={now}
          // A split tab draws several rows; the last one meets the branch.
          fold={i === keys.length - 1 ? fold : undefined}
          speaks={key === speakingKey}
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
  now,
  fold,
  speaks
}: {
  paneKey: string
  tab: Tab
  worktreeId: string
  focused: boolean
  onActivate: (tabId: string, paneKey: string) => void
  now: number
  fold: HandoffFold | undefined
  speaks: boolean
}): React.JSX.Element | null {
  const row = useAgentRowWithTabLabel(paneKey, tab)
  const terminalFront = useAppStore(
    (s) => s.activeWorktreeId === worktreeId && s.activeTabType !== 'browser'
  )
  const acknowledgedAt = useAppStore((s) => s.acknowledgedAgentsByPaneKey[paneKey] ?? 0)
  const { newHandoff } = useRowFacts(worktreeId, tab)
  if (!row) {
    return <TerminalRow tab={tab} worktreeId={worktreeId} fold={fold} speaks={speaks} />
  }
  const unvisited = row.rowSource === 'live' && acknowledgedAt < agentAttentionTurnAt(row.entry)
  return (
    <RowShell
      label="Terminali kapat"
      front={focused && terminalFront}
      handoff={newHandoff}
      fold={fold}
      onClose={() => closeProjectTab(worktreeId, tab.id)}
    >
      <RowSpeaksProvider value={speaks}>
        <CompactAgentRow
          agent={row}
          showModel={false}
          now={now}
          isUnvisited={unvisited}
          onActivate={onActivate}
          isFocusedPane={false}
          cacheTimerActive={false}
        />
      </RowSpeaksProvider>
    </RowShell>
  )
}

function TerminalRow({
  tab,
  worktreeId,
  fold,
  speaks
}: {
  tab: Tab
  worktreeId: string
  fold: HandoffFold | undefined
  speaks: boolean
}): React.JSX.Element {
  const generatedTitles = useAppStore((s) => s.settings?.tabAutoGenerateTitle === true)
  const label = useLiveTabLabel(tab.id, resolveUnifiedTabLabel(tab, generatedTitles, 'Terminal'))
  const { waiting, newHandoff } = useRowFacts(worktreeId, tab)
  const front = useAppStore(
    (s) =>
      s.activeWorktreeId === worktreeId &&
      s.activeTabType === tab.contentType &&
      (tab.contentType === 'terminal'
        ? s.activeTabId === tab.entityId
        : s.activeGroupIdByWorktree[worktreeId] === tab.groupId)
  )
  return (
    <RowShell
      label="Terminali kapat"
      front={front}
      handoff={newHandoff}
      fold={fold}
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
            (waiting && !newHandoff) || front
              ? 'font-semibold text-foreground'
              : 'text-foreground/80'
          )}
        >
          {label}
        </span>
        {speaks ? <SpeakingMark /> : null}
      </div>
    </RowShell>
  )
}
