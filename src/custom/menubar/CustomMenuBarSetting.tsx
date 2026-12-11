import type React from 'react'
import type { GlobalSettings } from '../../shared/settings/global-settings-types'
import { SearchableSetting } from '@/components/settings/section-layout/SearchableSetting'
import { SettingsSwitchRow } from '@/components/settings/form-controls/SettingsFormControls'
import { isWebClientLocation } from '@/app-shell/platform/web-client-location'
import { getRendererAppPlatform } from '@/app-shell/platform/renderer-app-platform'
import { isCustomFeatureEnabled } from '../features'

type CustomMenuBarSettings = Partial<GlobalSettings> & { customMenuBar?: boolean }

const TITLE = 'Özel menü çubuğu'
const DESCRIPTION =
  'Orca simgesinin yerine bildirimleri, Sesli modu ve Zoom’u gösteren kendi panelimizi koyar.'

export function CustomMenuBarSetting({
  settings,
  updateSettings
}: {
  settings: CustomMenuBarSettings
  updateSettings: (updates: Partial<GlobalSettings>) => void | Promise<void>
}): React.JSX.Element | null {
  if (
    getRendererAppPlatform() !== 'darwin' ||
    isWebClientLocation() ||
    !isCustomFeatureEnabled('custom-menubar', settings)
  ) {
    return null
  }
  const enabled = settings.customMenuBar === true
  return (
    <SearchableSetting
      title={TITLE}
      description={DESCRIPTION}
      keywords={['menu bar', 'menü çubuğu', 'tray', 'sesli', 'zoom', 'custom']}
    >
      <SettingsSwitchRow
        label={TITLE}
        description={DESCRIPTION}
        checked={enabled}
        onChange={() => {
          // Orca's own icon hides through its existing showMenuBarIcon path while ours is on.
          const next: CustomMenuBarSettings = { customMenuBar: !enabled, showMenuBarIcon: enabled }
          void updateSettings(next)
        }}
      />
    </SearchableSetting>
  )
}
