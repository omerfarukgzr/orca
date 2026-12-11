import type React from 'react'
import type { GlobalSettings } from '../../shared/settings/global-settings-types'
import { SearchableSetting } from '@/components/settings/section-layout/SearchableSetting'
import { SettingsSwitchRow } from '@/components/settings/form-controls/SettingsFormControls'
import { isProjectViewEnabled, projectViewToggleUpdates } from './project-view-model'
import { isCustomFeatureEnabled } from '../features'

const TITLE = 'Proje görünümü'
const DESCRIPTION =
  'Sol barda worktree yerine projeleri ve terminallerini gösterir. Her projenin tarayıcısı terminallerin arkasında durur, ⌥Tab ikisi arasında geçer.'

export function ProjectViewSetting({
  settings,
  updateSettings
}: {
  settings: Partial<GlobalSettings>
  updateSettings: (updates: Partial<GlobalSettings>) => void | Promise<void>
}): React.JSX.Element | null {
  if (!isCustomFeatureEnabled('project-view', settings)) {
    return null
  }
  const enabled = isProjectViewEnabled(settings)
  return (
    <SearchableSetting
      title={TITLE}
      description={DESCRIPTION}
      keywords={['project view', 'proje', 'sidebar', 'sol bar', 'browser', 'tarayıcı', 'custom']}
    >
      <SettingsSwitchRow
        label={TITLE}
        description={DESCRIPTION}
        checked={enabled}
        onChange={() =>
          void updateSettings(projectViewToggleUpdates(settings) as Partial<GlobalSettings>)
        }
      />
    </SearchableSetting>
  )
}
