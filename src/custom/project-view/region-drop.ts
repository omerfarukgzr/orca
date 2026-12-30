// Where a row dragged in the sidebar would land. Same rules as the strip's, turned upright.
import type { Tab } from '../../shared/workspace-layout/tab-groups/tab-types'
import type { Bundle } from '../tab-bundle/bundle-store'
import type { TabPlace } from '../tab-bundle/bundle-actions'
import type { RegionSection } from './region-bundles'

export type RegionLayout = {
  sections: readonly RegionSection[]
  /** The tab a handoff stands under. */
  openerOf: ReadonlyMap<Tab, Tab>
}

export type Dragged = { kind: 'tab'; tab: Tab } | { kind: 'bundle'; bundle: Bundle }

type Span = { top: number; bottom: number; left: number }
export type Measure = {
  row: (tabId: string) => Span | undefined
  name: (bundleId: string) => Span | undefined
}

export type RowDrop = {
  bundle: Bundle | null
  place: TabPlace
  /** Among its opener's handoffs: its bundle is not asked about. */
  orderOnly?: true
  /** Where the bar goes; null over a closed group's name, which lights up instead. */
  line: { y: number; left: number | null } | null
}

/** Share of a group's name, at its edges, that still means beside the group. */
const NAME_EDGE = 0.25
/** This far under the region's last group is after it. */
const PAST_END_PX = 4

type Unit = Span & { section: RegionSection; tab: Tab | null }

const middleOf = (span: Span): number => (span.top + span.bottom) / 2

function nearest<T extends Span>(units: readonly T[], y: number): T | undefined {
  const away = (unit: T): number => Math.max(unit.top - y, y - unit.bottom, 0)
  return units.reduce<T | undefined>(
    (best, unit) => (best && away(best) <= away(unit) ? best : unit),
    undefined
  )
}

/** Tabs that share one stored order: the same pane, and the same side of the pinned ones. */
const inOneLane =
  (tab: Tab) =>
  (other: Tab): boolean =>
    other.worktreeId === tab.worktreeId &&
    other.groupId === tab.groupId &&
    (other.isPinned === true) === (tab.isPinned === true)

/** A tab with the handoffs drawn under it. */
function rowSpan(section: RegionSection, at: number, measure: Measure): Span | undefined {
  const row = section.rows[at]
  const end = section.rows.findIndex((next, i) => i > at && next.depth <= row.depth)
  const last = section.rows.at(end === -1 ? -1 : end - 1) ?? row
  const top = measure.row(row.tab.id)
  const bottom = measure.row(last.tab.id)
  return top && bottom && { ...top, bottom: bottom.bottom }
}

function unitsOf(section: RegionSection, measure: Measure): Unit[] {
  const name = section.bundle ? measure.name(section.bundle.id) : undefined
  const rows = section.rows.flatMap(({ tab, depth }, i) => {
    const span = depth === 0 ? rowSpan(section, i, measure) : undefined
    return span ? [{ ...span, section, tab }] : []
  })
  return name ? [{ ...name, section, tab: null }, ...rows] : rows
}

const beside = (
  span: Span,
  side: TabPlace['side'],
  tab: Tab,
  bundle: Bundle | null,
  left: number | null
): RowDrop => ({
  bundle,
  place: { tabId: tab.id, side },
  line: { y: side === 'left' ? span.top - 2 : span.bottom + 2, left }
})

function besideOrIn(unit: Unit, isLast: boolean, y: number, root: (tab: Tab) => Tab): RowDrop {
  const { section, tab } = unit
  const { bundle, members, rows } = section
  const half = y < middleOf(unit) ? 'left' : 'right'
  if (!bundle) {
    return beside(unit, half, tab ?? members[0], null, null)
  }
  const last = members.at(-1) ?? members[0]
  if (isLast && y > unit.bottom + PAST_END_PX) {
    return beside(unit, 'right', last, null, null)
  }
  if (tab) {
    return beside(unit, half, root(tab), bundle, unit.left)
  }
  const share = (y - unit.top) / Math.max(1, unit.bottom - unit.top)
  if (share < NAME_EDGE) {
    return beside(unit, 'left', members[0], null, null)
  }
  if (rows.length === 0 && share > 1 - NAME_EDGE) {
    return beside(unit, 'right', last, null, null)
  }
  return {
    bundle,
    place: { tabId: members[0].id, side: 'left' },
    line: section.closed ? null : { y: unit.bottom + 2, left: unit.left }
  }
}

/** Null when the place asks for nothing: no such place, or where the row already is. */
export function rowDropAt(
  { sections, openerOf }: RegionLayout,
  dragged: Dragged,
  y: number,
  measure: Measure
): RowDrop | null {
  const root = (tab: Tab): Tab => {
    const opener = openerOf.get(tab)
    return opener ? root(opener) : tab
  }
  if (dragged.kind === 'bundle') {
    return bundleDropAt(sections, dragged.bundle, y, measure)
  }
  const { tab } = dragged
  const own = sections.find(({ members }) => members.includes(root(tab)))
  if (!own) {
    return null
  }
  const inLane = inOneLane(tab)
  const units = sections
    .flatMap((section) => unitsOf(section, measure))
    .filter((unit) => inLane(unit.tab ? root(unit.tab) : unit.section.members[0]))
  const opener = openerOf.get(tab)
  if (opener) {
    const over = units.find((unit) => y >= unit.top && y <= unit.bottom)
    const other = over && over.section.bundle?.id !== own.bundle?.id
    const drop = over && other ? besideOrIn(over, false, y, root) : null
    return drop?.bundle ? drop : besideSibling(own, tab, opener, openerOf, y, measure)
  }
  const unit = nearest(units, y)
  const drop = unit && besideOrIn(unit, unit === units.at(-1), y, root)
  if (!drop) {
    return null
  }
  const order = sections.flatMap(({ members }) => members).filter(inLane)
  const stays = drop.bundle?.id === own.bundle?.id && staysAt(order, [tab], drop.place)
  return stays ? null : drop
}

/** A handoff keeps its place under its opener; only its order among the opener's other handoffs moves. */
function besideSibling(
  section: RegionSection,
  tab: Tab,
  opener: Tab,
  openerOf: ReadonlyMap<Tab, Tab>,
  y: number,
  measure: Measure
): RowDrop | null {
  const inLane = inOneLane(tab)
  const siblings = section.rows.flatMap((row, i) => {
    const span =
      openerOf.get(row.tab) === opener && inLane(row.tab) ? rowSpan(section, i, measure) : undefined
    return span ? [{ ...span, tab: row.tab }] : []
  })
  const [first, last] = [siblings[0], siblings.at(-1)]
  if (!first || !last || y < first.top - PAST_END_PX || y > last.bottom + PAST_END_PX) {
    return null
  }
  const over = nearest(siblings, y) ?? first
  const side = y < middleOf(over) ? 'left' : 'right'
  const place: TabPlace = { tabId: over.tab.id, side }
  const order = siblings.map((sibling) => sibling.tab)
  return staysAt(order, [tab], place)
    ? null
    : { ...beside(over, side, over.tab, section.bundle, over.left), orderOnly: true }
}

/** Whole, and never into another group: the nearer end of it. */
function bundleDropAt(
  sections: readonly RegionSection[],
  bundle: Bundle,
  y: number,
  measure: Measure
): RowDrop | null {
  const own = sections.find((section) => section.bundle?.id === bundle.id)
  if (!own) {
    return null
  }
  const inLane = inOneLane(own.members[0])
  const units = sections.flatMap((section): Unit[] => {
    const parts = unitsOf(section, measure)
    const [first, last] = [parts[0], parts.at(-1)]
    return section.bundle && first && last ? [{ ...first, bottom: last.bottom }] : parts
  })
  const over = nearest(
    units.filter((unit) => inLane(unit.tab ?? unit.section.members[0])),
    y
  )
  if (!over) {
    return null
  }
  const side = y < middleOf(over) ? 'left' : 'right'
  const { members } = over.section
  const end = side === 'left' ? members[0] : (members.at(-1) ?? members[0])
  const drop = beside(over, side, over.tab ?? end, bundle, null)
  const order = sections.flatMap((section) => section.members).filter(inLane)
  return staysAt(order, own.members, drop.place) ? null : drop
}

function staysAt(order: readonly Tab[], moved: readonly Tab[], place: TabPlace): boolean {
  const at = order.findIndex((tab) => tab.id === place.tabId) + (place.side === 'right' ? 1 : 0)
  const from = order.indexOf(moved[0])
  return at >= from && at <= from + moved.length
}
