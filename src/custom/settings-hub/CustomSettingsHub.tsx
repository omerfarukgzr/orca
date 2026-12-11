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
  nextCustomFeatureState,
  type CustomFeatureId
} from '../features'
import { readForkBuildInfo } from './fork-info'
import { applyBottomPanelMasterSwitch } from './feature-gates'
import { customFeatureSwitchUpdates, isCustomFeatureOn } from './feature-switches'
import { HiddenRightSidebarTabs } from './HiddenRightSidebarTabs'
import { CUSTOM_SETTINGS_SECTION_ID } from './custom-settings-nav'

// Value each restart-only feature had when this Orca launched, to flag pending changes.
const launchState = new Map<string, boolean>()

function rememberLaunchState(settings: Partial<GlobalSettings>): void {
  for (const feature of CUSTOM_FEATURES) {
    if (!launchState.has(feature.id)) {
      launchState.set(feature.id, isCustomFeatureOn(feature.id, settings))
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
  const enabled = isCustomFeatureOn(id, settings)
  const pending = feature.applies === 'restart' && launchState.get(id) !== enabled
  const toggle = (): void => {
    if (id === 'bottom-panel') {
      applyBottomPanelMasterSwitch(!enabled)
    }
    void updateSettings(
      customFeatureSwitchUpdates(id, !enabled, settings) as Partial<GlobalSettings>
    )
  }
  const writeNumber = (key: string, value: number): void => {
    const updates: Partial<GlobalSettings> = {}
    // customFeatures is fork-only, so it is absent from the upstream GlobalSettings type.
    Reflect.set(
      updates,
      CUSTOM_FEATURES_SETTING,
      nextCustomFeatureState(settings, { number: { id, key, value } })
    )
    void updateSettings(updates)
  }
  const when = feature.applies === 'now' ? 'Hemen geçerli.' : 'Orca yeniden açılınca geçerli.'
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
        description={`${feature.description} ${when}`}
        checked={enabled}
        onChange={toggle}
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
              onChange={(value) => writeNumber(spec.key, value)}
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
      description="Bu forka eklenen bütün özellikler tek yerde: açınca çalışır, kapatınca Orca kendi haline döner."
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
      <HiddenRightSidebarTabs />
    </SettingsSection>
  )
}
