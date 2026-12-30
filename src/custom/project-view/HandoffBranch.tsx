import React, { useMemo } from 'react'
import type { Tab } from '../../shared/workspace-layout/tab-groups/tab-types'
import { useShownHandoffLinks } from '../tab-bundle/use-bundles'
import { handoffTree, type HandoffRow } from './project-view-model'

/** A handoff tab's title in Cave's "in use" blue (Theme.inUse, #9fc6ff), on terminal and agent rows alike. */
export const HANDOFF_ROW =
  '[&_.pv-row-title]:!text-[#9fc6ff] [&_.compact-agent-row_.truncate>span:first-child]:!text-[#9fc6ff]'

/** A followed handoff under the tab that opened it: one step in per level, tied to it by a ├ / └ branch
 * (the lines are drawn in project-row-size's CSS from data-pv-handoff). */
export function HandoffBranch({
  depth,
  last,
  children
}: {
  depth: number
  last: boolean
  children: React.ReactNode
}): React.JSX.Element {
  if (depth === 0) {
    return <>{children}</>
  }
  return (
    <div
      className="relative flex flex-col gap-[inherit]"
      data-pv-handoff={last ? 'last' : ''}
      style={{ marginLeft: `calc(var(--pv-row-text, 13px) * ${(1.4 * depth).toFixed(1)})` }}
    >
      {children}
    </div>
  )
}

/** The worktree's terminal tabs in sidebar order, each followed handoff right under its opener. */
export function useHandoffRows(terminals: readonly Tab[]): HandoffRow[] {
  const links = useShownHandoffLinks()
  return useMemo(() => handoffTree(terminals, links), [terminals, links])
}
