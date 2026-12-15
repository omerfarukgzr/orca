import { useEffect } from 'react'
import type { SettingsNavSection } from '@/components/settings/navigation/settings-navigation-types'
import { useSettingsNavigationMetadata } from '@/components/settings/navigation/useSettingsNavigationMetadata'

/**
 * Hands the Settings list to the rail. Its own lazy chunk: the list carries every Settings page's
 * search text, which must not load before first paint.
 */
export default function RailSettingsSections({
  onSections
}: {
  onSections: (sections: SettingsNavSection[]) => void
}): null {
  const sections = useSettingsNavigationMetadata()
  useEffect(() => onSections(sections), [onSections, sections])
  return null
}
