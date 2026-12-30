// The rows of one region cut where its tab groups start and end.
import type { Tab } from '../../shared/workspace-layout/tab-groups/tab-types'
import { sideBySide } from '../tab-bundle/bundle-order'
import type { Bundle } from '../tab-bundle/bundle-store'
import type { BundleOf } from '../tab-bundle/use-bundles'
import type { FoldableHandoffRow } from './handoff-fold'

/** One group, or the tabs that stand in none between two groups. */
export type RegionSection = {
  bundle: Bundle | null
  closed: boolean
  /** Its tabs, closed or not; a handoff counts with its opener, as in the strip. */
  members: Tab[]
  rows: FoldableHandoffRow[]
}

/** Each opener goes with its handoffs, and a group's openers stand together. A closed group keeps the rows `keep` names, drawn plainly. */
export function regionSections(
  rows: readonly FoldableHandoffRow[],
  bundleOf: BundleOf,
  closed: Readonly<Record<string, true>>,
  keep: (tab: Tab) => boolean
): RegionSection[] {
  const blocks: FoldableHandoffRow[][] = []
  for (const row of rows) {
    if (row.depth === 0) {
      blocks.push([row])
    } else {
      blocks.at(-1)?.push(row)
    }
  }
  const sections: RegionSection[] = []
  for (const row of sideBySide(blocks, ([root]) => bundleOf(root.tab)?.id).flat()) {
    let section = sections.at(-1)
    if (row.depth === 0) {
      const bundle = bundleOf(row.tab) ?? null
      if (!section || section.bundle?.id !== bundle?.id) {
        section = {
          bundle,
          closed: bundle !== null && closed[bundle.id] === true,
          members: [],
          rows: []
        }
        sections.push(section)
      }
      section.members.push(row.tab)
    }
    if (section && !section.closed) {
      section.rows.push(row)
    } else if (section && keep(row.tab)) {
      section.rows.push({ ...row, depth: 0, last: false, handoffs: 0, folded: false })
    }
  }
  return sections
}
