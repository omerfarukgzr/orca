// Fork feature registry: one row here makes a card in Settings › Kişisel. Safe for main and renderer.

export const CUSTOM_FEATURES_SETTING = 'customFeatures'

export type CustomFeatureNumber = {
  key: string
  label: string
  default: number
  min: number
  max: number
}

export type CustomFeature = {
  id: string
  title: string
  description: string
  defaultEnabled: boolean
  /** 'now': takes effect at once; 'restart': on next Orca launch. */
  applies: 'now' | 'restart'
  numbers?: readonly CustomFeatureNumber[]
  /** mac-only features are hidden elsewhere. */
  macOnly?: boolean
}

export const CUSTOM_FEATURES = [
  {
    id: 'short-notifications',
    title: 'Kısa bildirimler',
    description:
      'Masaüstü bildiriminin başlığını ve metnini ilk satıra indirip kelime sınırında kısaltır.',
    defaultEnabled: true,
    applies: 'now',
    numbers: [
      { key: 'titleMax', label: 'Başlık sınırı (karakter)', default: 52, min: 10, max: 200 },
      { key: 'bodyMax', label: 'Metin sınırı (karakter)', default: 90, min: 10, max: 500 }
    ]
  },
  {
    id: 'claude-notice',
    title: 'Cave usulü Claude bildirimi',
    description:
      'Claude bitince ya da izin isteyince bildirim Cave’deki gibi gelir: başlıkta proje, altında “✅ Bitti” ya da “✋ İzin bekliyor” ve sekme adı, metinde cevabın sondaki 🔇 satırı.',
    defaultEnabled: true,
    applies: 'now'
  },
  {
    id: 'quiet-terminal-bell',
    title: 'Terminal zili bildirim göstermesin',
    description:
      'Terminalde zil çalınca (“… içinde zil çaldı”) masaüstü bildirimi gelmez. Ayarlardaki Terminal zili seçeneği açık olsa da geçerlidir.',
    defaultEnabled: true,
    applies: 'now'
  },
  {
    id: 'import-cave-accounts',
    title: 'Cave hesaplarını içe aktarma',
    description:
      'Açılışta Cave’in kayıtlı Claude hesaplarını Orca’nın hesap listesine ekler, oturumlarını Cave’den güncel tutar.',
    defaultEnabled: true,
    applies: 'restart',
    macOnly: true
  },
  {
    id: 'cave-account-switch',
    title: 'Hesap geçişi Cave üzerinden',
    description:
      'Orca’da bir Claude hesabına basınca hesabı Cave değiştirir: Claude Code, Chrome’daki Claude eklentisi ve açık oturumlar Cave’deki gibi yeni hesaba geçer. Hesap nereden değişirse değişsin Orca tarayıcısındaki claude.ai oturumu ve Claude eklentisi de onu izler.',
    defaultEnabled: true,
    applies: 'now',
    macOnly: true
  },
  {
    id: 'weekly-usage-headline',
    title: 'Kullanımda hep haftalık',
    description:
      'Alt bar, Kompakt görünüm ve hesap satırları tek sayı olarak hep haftalık kullanımı gösterir; 5 saatlik pencere yalnız ayrıntılarda görünür.',
    defaultEnabled: true,
    applies: 'now'
  },
  {
    id: 'disable-auto-updater',
    title: 'Otomatik güncellemeyi kapat',
    description: 'Orca’nın kendi sürümünü indirip forkun üstüne yazmasını engeller.',
    defaultEnabled: true,
    applies: 'restart'
  },
  {
    id: 'custom-menubar',
    title: 'Özel menü çubuğu',
    description:
      'Menü çubuğunda Orca simgesinin yerine bildirimleri, Sesli modu ve Zoom’u gösteren kendi panelimizi koyar.',
    defaultEnabled: true,
    applies: 'now',
    macOnly: true
  },
  {
    id: 'project-view',
    title: 'Proje görünümü',
    description:
      'Sol barda worktree listesi yerine projeleri, terminallerini ve tarayıcı sayfalarını gösterir.',
    defaultEnabled: true,
    applies: 'now'
  },
  {
    id: 'bottom-panel',
    title: 'Alt Git paneli',
    description:
      'Gizlenen eklenti panellerini alttan açar ve sağ paneldeki yerleşik sekmeleri gizlemeye izin verir.',
    defaultEnabled: true,
    applies: 'now'
  },
  {
    id: 'lsp',
    title: 'Kod gezintisi (LSP)',
    description:
      'Editörde Go ve TypeScript için tanıma git, kullanımları bul ve üstüne gelince bilgi gösterir (gopls, vtsls).',
    defaultEnabled: true,
    applies: 'restart'
  },
  {
    id: 'app-rail-shortcuts',
    title: 'Ayar kısayolları',
    description:
      'Sol ince çubuğa Ayarlar bölümlerini kısayol olarak ekler; çubuğa sağ tıklayıp Özelleştir menüsünden seçilir.',
    defaultEnabled: true,
    applies: 'now'
  },
  {
    id: 'editor-links',
    title: 'Editör linkleri Orca’da',
    description:
      'Editörde tıklanan http(s) linklerini terminaldeki linkler gibi Orca’nın yönlendirmesinden geçirip projenin tarayıcısında açar.',
    defaultEnabled: true,
    applies: 'now'
  },
  {
    id: 'jetbrains-file-colors',
    title: 'JetBrains dosya renkleri',
    description:
      'Dosya ağacında, sekmelerde ve kaynak kontrolünde git durumunu harf rozeti olmadan yalnız JetBrains renkleriyle gösterir.',
    defaultEnabled: true,
    applies: 'now'
  },
  {
    id: 'cmd-t-by-focus',
    title: '⌘T odağa göre',
    description:
      'Tarayıcı sekmesi öndeyken (sayfanın içine tıklanmışken de) ⌘T yeni tarayıcı sekmesi açar; terminalde yeni terminal açmaya devam eder.',
    defaultEnabled: true,
    applies: 'now'
  }
] as const satisfies readonly CustomFeature[]

export type CustomFeatureId = (typeof CUSTOM_FEATURES)[number]['id']

export type CustomFeatureState = {
  enabled?: Partial<Record<string, boolean>>
  numbers?: Partial<Record<string, number>>
}

type SettingsLike = object | null | undefined

let settingsSource: (() => SettingsLike) | null = null

/** Main registers its store once; the renderer passes settings explicitly. */
export function setCustomSettingsSource(source: () => SettingsLike): void {
  settingsSource = source
}

export function readCustomFeatureState(settings: SettingsLike): CustomFeatureState {
  const raw = settings == null ? undefined : Reflect.get(settings, CUSTOM_FEATURES_SETTING)
  return raw && typeof raw === 'object' ? { ...raw } : {}
}

export function getCustomFeature(id: CustomFeatureId): CustomFeature {
  const feature: CustomFeature | undefined = CUSTOM_FEATURES.find((entry) => entry.id === id)
  if (!feature) {
    throw new Error(`Unknown custom feature: ${id}`)
  }
  return feature
}

export function isCustomFeatureEnabled(
  id: CustomFeatureId,
  settings: SettingsLike = settingsSource?.()
): boolean {
  const value = readCustomFeatureState(settings).enabled?.[id]
  return typeof value === 'boolean' ? value : getCustomFeature(id).defaultEnabled
}

/** Main without a registered store (tests, tools) keeps upstream's updater. */
export function isForkUpdaterDisabled(): boolean {
  return settingsSource !== null && isCustomFeatureEnabled('disable-auto-updater')
}

export function getCustomFeatureNumber(
  id: CustomFeatureId,
  key: string,
  settings: SettingsLike = settingsSource?.()
): number {
  const spec = getCustomFeature(id).numbers?.find((n) => n.key === key)
  if (!spec) {
    throw new Error(`Unknown custom feature number ${id}.${key}`)
  }
  const value = readCustomFeatureState(settings).numbers?.[`${id}.${key}`]
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(spec.max, Math.max(spec.min, Math.round(value)))
    : spec.default
}

/** The whole `customFeatures` value to write after one change. */
export function nextCustomFeatureState(
  settings: SettingsLike,
  change:
    | { enabled: { id: CustomFeatureId; value: boolean } }
    | { number: { id: CustomFeatureId; key: string; value: number } }
): CustomFeatureState {
  const current = readCustomFeatureState(settings)
  if ('enabled' in change) {
    return {
      ...current,
      enabled: { ...current.enabled, [change.enabled.id]: change.enabled.value }
    }
  }
  const { id, key, value } = change.number
  return { ...current, numbers: { ...current.numbers, [`${id}.${key}`]: value } }
}
