import { useAppStore } from '@/store/index'
import {
  getProjectGroupingSettings,
  type ProjectGroupingClientSettings,
  type ProjectGroupingSettings
} from '../../shared/project/grouping/project-grouping-settings'
import { isCustomFeatureEnabled } from '../features'
import { isProjectViewEnabled } from './project-view-model'

const PER_CHECKOUT: ProjectGroupingSettings = { mode: 'separate' }

/** A project card lists one checkout, so a repository open on two Macs gets a header for each. */
export function projectViewGroupingSettings(
  settings: ProjectGroupingClientSettings | null | undefined
): ProjectGroupingSettings | undefined {
  return isProjectViewEnabled(settings) ? PER_CHECKOUT : getProjectGroupingSettings(settings)
}

/** Hosts menu hook: picking a host shows that one; "All hosts" is the only way to show them all. */
export function usePicksOneHost(): boolean {
  return useAppStore((s) => isCustomFeatureEnabled('pick-one-host', s.settings))
}
