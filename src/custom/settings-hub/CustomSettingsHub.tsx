import type React from 'react'
import { useEffect, useState } from 'react'
import type { GlobalSettings } from '../../shared/settings/global-settings-types'
import type { SettingsRenderContext } from '@/components/settings/page/settings-render-context'
import { SettingsSection } from '@/components/settings/section-layout/SettingsSection'
import {
  SETTINGS_GROUP_NESTED_INSET_CLASS,
  SettingsGroup
} from '@/components/settings/section-layout/SettingsGroup'
import {
  NumberField,
  SettingsBadge,
  SettingsRow,
  SettingsSwitchRow
} from '@/components/settings/form-controls/SettingsFormControls'
import { getRendererAppPlatform } from '@/app-shell/platform/renderer-app-platform'
import {
  CUSTOM_FEATURES,
  type CustomFeature,
  CUSTOM_FEATURES_SETTING,
  getCustomFeatureNumber,
  isCustomFeatureEnabled,
  nextCustomFeatureState,
  type CustomFeatureId
} from '../features'
import { readForkBuildInfo } from './fork-info'
import { applyBottomPanelMasterSwitch } from './feature-gates'
import { CUSTOM_SETTINGS_SECTION_ID } from './custom-settings-nav'

// Extra writes so a switched-off feature leaves Orca exactly as upstream ships it.
const MASTER_SIDE_EFFECTS: Partial<
  Record<
    CustomFeatureId,
    (on: boolean, settings: Partial<GlobalSettings>) => Partial<GlobalSettings>
  >
> = {
  // Our tray replaces Orca's icon only while both switches are on.
  'custom-menubar': (on, settings) =>
    Reflect.get(settings, 'customMenuBar') === true ? { showMenuBarIcon: !on } : {},
  // Project view forces links into Orca; off gives back the user's saved choice.
  'project-view': (on, settings) =>
    Reflect.get(settings, 'customProjectView') === true
      ? {
          openLinksInApp:
            on || Reflect.get(settings, 'customProjectViewSavedOpenLinksInApp') === true
        }
      : {},
  'bottom-panel': (on) => {
    applyBottomPanelMasterSwitch(on)
    return {}
  }
}

// Value each restart-only feature had when this Orca launched, to flag pending changes.
const launchState = new Map<string, boolean>()

function rememberLaunchState(settings: Partial<GlobalSettings>): void {
  for (const feature of CUSTOM_FEATURES) {
    if (!launchState.has(feature.id)) {
      launchState.set(feature.id, isCustomFeatureEnabled(feature.id, settings))
    }
  }
}

function ForkInfoGroup(): React.JSX.Element {
  const [version, setVersion] = useState<string | null>(null)
  useEffect(() => {
    void window.api.updater.getVersion().then(setVersion)
  }, [])
  const info = readForkBuildInfo()
  const unknown = 'bilinmiyor'
  return (
    <SettingsGroup title="Fork">
      <SettingsRow label="Sürüm" control={<span className="text-sm">{version ?? '…'}</span>} />
      <SettingsRow
        label="Dal"
        description={
          info?.commit
            ? `commit ${info.commit}${info.dirty ? ' + commit edilmemiş değişiklik' : ''}`
            : undefined
        }
        control={<span className="text-sm">{info?.branch ?? unknown}</span>}
      />
      <SettingsRow
        label="Upstream"
        description={
          info?.builtAt
            ? `Derleme anındaki bilgi (${info.builtAt}), son git fetch'e göre.`
            : 'Bu derlemeye fork bilgisi gömülmemiş.'
        }
        control={
          <span className="text-sm">
            {typeof info?.upstreamAhead === 'number'
              ? `${info.upstreamAhead} commit önde`
              : unknown}
            {typeof info?.forkCommits === 'number' ? ` · forkta ${info.forkCommits} commit` : ''}
          </span>
        }
      />
    </SettingsGroup>
  )
}

function FeatureRows({
  feature,
  settings,
  updateSettings
}: {
  feature: CustomFeature & { id: CustomFeatureId }
  settings: Partial<GlobalSettings>
  updateSettings: (updates: Partial<GlobalSettings>) => void | Promise<void>
}): React.JSX.Element {
  const id: CustomFeatureId = feature.id
  const enabled = isCustomFeatureEnabled(id, settings)
  const pending = feature.applies === 'restart' && launchState.get(id) !== enabled
  const write = (change: Parameters<typeof nextCustomFeatureState>[1]): void => {
    const updates: Partial<GlobalSettings> = {
      ...('enabled' in change ? MASTER_SIDE_EFFECTS[id]?.(change.enabled.value, settings) : {})
    }
    // customFeatures is fork-only, so it is absent from the upstream GlobalSettings type.
    Reflect.set(updates, CUSTOM_FEATURES_SETTING, nextCustomFeatureState(settings, change))
    void updateSettings(updates)
  }
  const when = feature.applies === 'now' ? 'Hemen geçerli.' : 'Orca yeniden açılınca geçerli.'
  const where = feature.settingLocation
    ? ` Kendi seçeneği ${feature.settingLocation}'da; burada kapalıysa orada görünmez.`
    : ''
  return (
    <>
      <SettingsSwitchRow
        label={
          <span className="inline-flex items-center gap-1.5">
            {feature.title}
            {pending ? <SettingsBadge tone="accent">Yeniden açınca</SettingsBadge> : null}
          </span>
        }
        ariaLabel={feature.title}
        description={`${feature.description} ${when}${where}`}
        checked={enabled}
        onChange={() => write({ enabled: { id, value: !enabled } })}
      />
      {enabled
        ? feature.numbers?.map((spec) => (
            <NumberField
              key={spec.key}
              className={SETTINGS_GROUP_NESTED_INSET_CLASS}
              label={spec.label}
              value={getCustomFeatureNumber(id, spec.key, settings)}
              defaultValue={spec.default}
              min={spec.min}
              max={spec.max}
              integer
              onChange={(value) => write({ number: { id, key: spec.key, value } })}
            />
          ))
        : null}
    </>
  )
}

export function CustomSettingsHub({
  context
}: {
  context: SettingsRenderContext
}): React.JSX.Element {
  const { model, navigation } = context
  const settings = model.settings
  rememberLaunchState(settings)
  const isMac = getRendererAppPlatform() === 'darwin'
  return (
    <SettingsSection
      id={CUSTOM_SETTINGS_SECTION_ID}
      title="Kişisel"
      description="Bu forka eklenen bütün özellikler. Burada kapatılan özellik Orca'yı o konuda orijinal haline döndürür."
      searchEntries={navigation.getSectionSearchEntries(CUSTOM_SETTINGS_SECTION_ID)}
    >
      <ForkInfoGroup />
      <SettingsGroup title="Özellikler">
        {CUSTOM_FEATURES.filter(
          (feature) => isMac || !('macOnly' in feature && feature.macOnly)
        ).map((feature) => (
          <FeatureRows
            key={feature.id}
            feature={feature}
            settings={settings}
            updateSettings={model.updateSettings}
          />
        ))}
      </SettingsGroup>
    </SettingsSection>
  )
}
