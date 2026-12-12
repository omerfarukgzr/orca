import { useAppStore } from '@/store/index'
import type { Translate } from '@/i18n/use-translate'
import type {
  ProviderRateLimits,
  RateLimitWindow
} from '../shared/agent-usage/rate-limits/rate-limit-types'
import { isCustomFeatureEnabled } from './features'

type Section = { label: string; window: RateLimitWindow }

/** The weekly window stands for the provider in every one-number spot (status bar, compact row,
 *  account rows), so the number never silently flips between 5h and weekly; 5h stays in details. */
export function weeklyUsageHeadline(
  p: ProviderRateLimits,
  t: Translate | undefined,
  label: (p: ProviderRateLimits, s: Section, remaining: boolean, t?: Translate) => string
): Section | null {
  const weekly = p.weekly
  if (
    !weekly ||
    typeof weekly.usedPercent !== 'number' ||
    !isCustomFeatureEnabled('weekly-usage-headline', useAppStore.getState().settings)
  ) {
    return null
  }
  return { label: label(p, { label: '', window: weekly }, true, t), window: weekly }
}
