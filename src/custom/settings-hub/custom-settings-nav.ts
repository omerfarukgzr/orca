import { UserRound } from 'lucide-react'
import type { SettingsNavSection } from '@/components/settings/navigation/settings-navigation-types'
import { CUSTOM_FEATURES } from '../features'

export const CUSTOM_SETTINGS_SECTION_ID = 'custom'

export function buildCustomSettingsSections(): SettingsNavSection[] {
  return [
    {
      id: CUSTOM_SETTINGS_SECTION_ID,
      title: 'Kişisel',
      description: 'Bu forka eklenen özellikler: aç, kapa, ayarla.',
      icon: UserRound,
      group: 'setup',
      searchEntries: [
        { title: 'Kişisel', keywords: ['fork', 'custom', 'kişisel', 'özellik', 'sürüm'] },
        ...CUSTOM_FEATURES.map((feature) => ({
          title: feature.title,
          description: feature.description,
          keywords: ['fork', 'custom', 'kişisel']
        }))
      ]
    }
  ]
}
