// What the sidebar and the strip draw bundles from; follows this Mac's record and the paired one's.
import { useMemo, useSyncExternalStore } from 'react'
import { useAppStore } from '@/store/index'
import type { Tab } from '../../shared/workspace-layout/tab-groups/tab-types'
import { isCustomFeatureEnabled } from '../features'
import type { HandoffLinks } from '../handoff-links/handoff-links-types'
import { useHandoffLinks } from '../handoff-links/use-handoff-links'
import { publishedRows, subscribePublishedMenus } from '../host-menu/published-menus'
import { bundleReader, linksWithinBundles, usePendingEdits } from './bundle-actions'
import { useSavedBundles, type Bundle } from './bundle-store'

export type BundleOf = (tab: Tab) => Bundle | undefined

function useBundleSources() {
  const enabled = useAppStore((s) => isCustomFeatureEnabled('tab-bundle', s.settings))
  const saved = useSavedBundles()
  const rows = useSyncExternalStore(subscribePublishedMenus, publishedRows)
  const edits = usePendingEdits((s) => s.edits)
  return useMemo(() => (enabled ? { saved, rows, edits } : null), [enabled, saved, rows, edits])
}

const NONE: BundleOf = () => undefined

export function useBundleOf(): BundleOf {
  const sources = useBundleSources()
  return useMemo(() => (sources ? bundleReader(sources) : NONE), [sources])
}

/** The handoff links as both the strip and the sidebar draw them. */
export function useShownHandoffLinks(): HandoffLinks {
  const links = useHandoffLinks()
  const sources = useBundleSources()
  return useMemo(() => (sources ? linksWithinBundles(links, sources) : links), [links, sources])
}
