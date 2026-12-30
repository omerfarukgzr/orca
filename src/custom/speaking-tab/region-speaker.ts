// Where the sidebar shows the speaker: its own row, or what it is folded into.
import type { Tab } from '../../shared/workspace-layout/tab-groups/tab-types'
import type { RegionLayout } from '../project-view/region-drop'
import { speaksInTab, useSpeakingSpot, type SpeakingSpot } from './speaking-live'

export type RegionSpeaker = { spot: SpeakingSpot; tab?: Tab; bundleId?: string }

export function useRegionSpeaker({ sections, openerOf }: RegionLayout): RegionSpeaker | null {
  const spot = useSpeakingSpot()
  if (spot === null) {
    return null
  }
  const shown = new Set(sections.flatMap((section) => section.rows.map((row) => row.tab)))
  const tabs = [...sections.flatMap((section) => section.members), ...openerOf.keys()]
  let tab = tabs.find((one) => speaksInTab(spot, one.entityId))
  while (tab && !shown.has(tab)) {
    const opener = openerOf.get(tab)
    if (!opener) {
      const bundleId = sections.find((section) => section.members.includes(tab!))?.bundle?.id
      return bundleId ? { spot, bundleId } : null
    }
    tab = opener
  }
  return tab ? { spot, tab } : null
}
