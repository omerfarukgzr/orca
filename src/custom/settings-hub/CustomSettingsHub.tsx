import type React from 'react'
import { useEffect, useState } from 'react'
import { ChevronRight, FolderOpen, Search } from 'lucide-react'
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
import { Switch } from '@/components/ui/switch'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { getRendererAppPlatform } from '@/app-shell/platform/renderer-app-platform'
import { cn } from '@/lib/class-names'
import {
  CUSTOM_FEATURE_GROUPS,
  CUSTOM_FEATURES,
  type CustomFeature,
  CUSTOM_FEATURES_SETTING,
  getCustomFeatureNumber,
  isCustomSafeMode,
  nextCustomFeatureState,
  type CustomFeatureId
} from '../features'
import { readForkBuildInfo } from './fork-info'
import { applyBottomPanelMasterSwitch } from './feature-gates'
import {
  customFeatureSwitchUpdates,
  isCustomFeatureOn,
  safeModeUpdates,
  withoutSafeMode
} from './feature-switches'
import { HiddenRightSidebarTabs } from './HiddenRightSidebarTabs'
import { CUSTOM_SETTINGS_SECTION_ID } from './custom-settings-nav'

type Feature = CustomFeature & { id: CustomFeatureId }
type Settings = Partial<GlobalSettings>
type Update = (updates: Settings) => void | Promise<void>

// Value each restart-only feature had when this Orca launched, to flag pending changes.
const launchState = new Map<string, boolean>()

function rememberLaunchState(settings: Settings): void {
  for (const feature of CUSTOM_FEATURES) {
    if (!launchState.has(feature.id)) {
      launchState.set(feature.id, isCustomFeatureOn(feature.id, settings))
    }
  }
}

const normalize = (text: string): string => text.toLocaleLowerCase('tr')

function matches(feature: Feature, query: string): boolean {
  return !query || normalize(`${feature.title} ${feature.description}`).includes(query)
}

function ForkInfoGroup(): React.JSX.Element {
  const [version, setVersion] = useState<string | null>(null)
  useEffect(() => {
    void window.api.updater.getVersion().then(setVersion)
  }, [])
  const info = readForkBuildInfo()
  const unknown = 'bilinmiyor'
  return (
    <SettingsGroup title="Bu derleme">
      <SettingsRow
        label="Sürüm"
        control={
          <span className="text-sm">
            {typeof info?.build === 'number' ? `#${info.build} · ` : ''}
            {version ?? '…'}
          </span>
        }
      />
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

/** "Hepsini kapat" and the event log: the two tools for finding which feature causes a side effect. */
function TroubleshootGroup({
  settings,
  updateSettings
}: {
  settings: Settings
  updateSettings: Update
}): React.JSX.Element {
  const safeMode = isCustomSafeMode(settings)
  const [logPath, setLogPath] = useState<string | null>(null)
  const toggleSafeMode = (): void => {
    const next = !safeMode
    // Built-in right panel tabs hidden by the bottom panel come back while everything is off.
    if (isCustomFeatureOn('bottom-panel', withoutSafeMode(settings))) {
      applyBottomPanelMasterSwitch(!next)
    }
    void updateSettings(safeModeUpdates(next, settings) as Settings)
  }
  return (
    <SettingsGroup title="Sorun ararken">
      <SettingsSwitchRow
        label={
          <span className="inline-flex items-center gap-1.5">
            Hepsini kapat
            {safeMode ? <SettingsBadge tone="accent">Açık</SettingsBadge> : null}
          </span>
        }
        ariaLabel="Hepsini kapat"
        description="Bütün özel özellikler bir anda kapanır, Orca kendi haline döner. Sorun bununla da sürüyorsa kaynağı Orca'nın kendisidir; geçiyorsa kapatıp özellikleri yarı yarıya açarak suçluyu bulursun. Anahtarların kendi ayarı saklanır, kapatınca hepsi eski haline gelir. Otomatik güncellemeyi kapatma ve olay günlüğü açık kalır. LSP Orca yeniden açılınca kapanır."
        checked={safeMode}
        onChange={toggleSafeMode}
      />
      <SettingsRow
        label="Olay günlüğü dosyası"
        description={
          logPath ??
          'Tıklar, kısayollar, odak, sekme ve çalışma alanı değişimleri ve özel kancalar burada sırayla durur. Bir yan etki görünce dosyayı aç ya da Claude’a "olay günlüğüne bak" de.'
        }
        control={
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              void window.orcaEventLog?.reveal().then(setLogPath)
            }}
          >
            <FolderOpen className="size-3.5" />
            Finder’da göster
          </Button>
        }
      />
    </SettingsGroup>
  )
}

function FeatureRow({
  feature,
  settings,
  updateSettings,
  child,
  parentOn,
  forceOpen
}: {
  feature: Feature
  settings: Settings
  updateSettings: Update
  child: boolean
  parentOn: boolean
  forceOpen: boolean
}): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const id: CustomFeatureId = feature.id
  const safeMode = isCustomSafeMode(settings)
  const own = withoutSafeMode(settings)
  const enabled = isCustomFeatureOn(id, own)
  const running = isCustomFeatureOn(id, settings)
  const pending = feature.applies === 'restart' && launchState.get(id) !== running
  const shown = open || forceOpen
  const toggle = (): void => {
    if (id === 'bottom-panel' && !safeMode) {
      applyBottomPanelMasterSwitch(!enabled)
    }
    void updateSettings(customFeatureSwitchUpdates(id, !enabled, settings) as Settings)
  }
  const writeNumber = (key: string, value: number): void => {
    const updates: Settings = {}
    // customFeatures is fork-only, so it is absent from the upstream GlobalSettings type.
    Reflect.set(
      updates,
      CUSTOM_FEATURES_SETTING,
      nextCustomFeatureState(settings, { number: { id, key, value } })
    )
    void updateSettings(updates)
  }
  const idle = (safeMode && !feature.keepInSafeMode) || !parentOn
  return (
    <div className={cn(child && 'ml-5 border-l border-border/60 pl-3')} data-custom-feature={id}>
      <div className={cn('flex items-center gap-3 py-2', idle && 'opacity-60')}>
        <button
          type="button"
          className="flex min-w-0 grow items-center gap-1.5 text-left text-sm"
          aria-expanded={shown}
          onClick={() => setOpen(!open)}
        >
          <ChevronRight
            className={cn(
              'size-3.5 shrink-0 text-muted-foreground transition-transform',
              shown && 'rotate-90'
            )}
          />
          <span className="truncate">{feature.title}</span>
          {feature.applies === 'restart' ? (
            <SettingsBadge tone="muted">yeniden açınca</SettingsBadge>
          ) : null}
          {pending ? <SettingsBadge tone="accent">Bekliyor</SettingsBadge> : null}
        </button>
        <Switch checked={enabled} onCheckedChange={toggle} aria-label={feature.title} />
      </div>
      {shown ? (
        <p className="pb-2 pl-5 text-xs text-muted-foreground select-text">
          {feature.description}
          {!parentOn ? ' Bağlı olduğu özellik kapalı olduğu için şu an çalışmıyor.' : ''}
        </p>
      ) : null}
      {enabled && shown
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
    </div>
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
  const [query, setQuery] = useState('')
  const isMac = getRendererAppPlatform() === 'darwin'
  const features: Feature[] = CUSTOM_FEATURES.filter(
    (feature) => isMac || !('macOnly' in feature && feature.macOnly)
  )
  const own = withoutSafeMode(settings)
  const onCount = features.filter((feature) => isCustomFeatureOn(feature.id, own)).length
  const q = normalize(query.trim())
  const childrenOf = (id: string): Feature[] =>
    features.filter((feature) => feature.requires === id)
  return (
    <SettingsSection
      id={CUSTOM_SETTINGS_SECTION_ID}
      title="Kişisel"
      description={`Bu forka eklenen özellikler. Açınca çalışır, kapatınca Orca kendi haline döner. ${isCustomSafeMode(settings) ? 'Şu an hepsi kapalı (Hepsini kapat açık).' : `${onCount}/${features.length} açık.`} Ne yaptığını görmek için satıra tıkla.`}
      searchEntries={navigation.getSectionSearchEntries(CUSTOM_SETTINGS_SECTION_ID)}
    >
      <TroubleshootGroup settings={settings} updateSettings={model.updateSettings} />
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Özellik ara: artı, bildirim, terminal…"
          className="pl-8"
          aria-label="Özellik ara"
        />
      </div>
      {CUSTOM_FEATURE_GROUPS.map((group) => {
        const roots = features.filter((feature) => feature.group === group && !feature.requires)
        const rows = roots.flatMap((root) => {
          const kids = childrenOf(root.id).filter((kid) => matches(kid, q))
          return matches(root, q) || kids.length > 0 ? [{ root, kids }] : []
        })
        if (rows.length === 0) {
          return null
        }
        return (
          <SettingsGroup key={group} title={group}>
            {rows.map(({ root, kids }) => (
              <div key={root.id}>
                <FeatureRow
                  feature={root}
                  settings={settings}
                  updateSettings={model.updateSettings}
                  child={false}
                  parentOn
                  forceOpen={q.length > 0}
                />
                {kids.map((kid) => (
                  <FeatureRow
                    key={kid.id}
                    feature={kid}
                    settings={settings}
                    updateSettings={model.updateSettings}
                    child
                    parentOn={isCustomFeatureOn(root.id, own)}
                    forceOpen={q.length > 0}
                  />
                ))}
              </div>
            ))}
          </SettingsGroup>
        )
      })}
      <HiddenRightSidebarTabs />
      <ForkInfoGroup />
    </SettingsSection>
  )
}
