// Shapes of the fork feature catalog (feature-catalog.ts holds the rows).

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
  /** Heading the Kişisel page lists the feature under. */
  group: CustomFeatureGroup
  /** Runs only while this other feature is on too; listed under it. */
  requires?: string
  /** Stays as set when "Hepsini kapat" is on: a guard or a recorder, not a behaviour. */
  keepInSafeMode?: boolean
}

export const CUSTOM_FEATURE_GROUPS = [
  'Proje görünümü',
  'Sekmeler ve kısayollar',
  'Claude',
  'Bildirimler',
  'Editör',
  'Paneller',
  'Görünüm ve sistem'
] as const

export type CustomFeatureGroup = (typeof CUSTOM_FEATURE_GROUPS)[number]
