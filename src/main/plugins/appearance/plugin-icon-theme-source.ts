import type { GlobalSettings } from '../../../shared/settings/global-settings-types'
import type { PluginEventName } from '../../../shared/plugins/manifest/plugin-manifest'
import type {
  PluginIconThemeMetadata,
  PluginIconThemeRegistration
} from '../../../shared/plugins/artifacts/plugin-icon-theme-artifact'
import type {
  PluginIconTheme,
  PluginIconThemeChanged
} from '../../../shared/plugins/workers/plugin-host-api-icon-theme'

/** What `appearance.readIconTheme` reads: the icon theme this Orca's own profile selected. */
export type PluginIconThemeSource = {
  read(): Promise<PluginIconTheme | null>
}

type IconThemeRegistry = {
  list(): PluginIconThemeMetadata[]
  load(id: string): Promise<PluginIconThemeRegistration | null>
}

type IconThemeStore = {
  getSettings(): Pick<GlobalSettings, 'pluginIconTheme'>
  onSettingsChanged(listener: () => void): () => void
}

type PluginEvents = {
  emitEvent(event: PluginEventName, payload: unknown): void
  wantsEvent(event: PluginEventName): boolean
  /** Fires after each reconcile; a theme's content or availability may have changed. */
  onChanged(listener: () => void): () => void
}

/** The theme the renderer draws now: the selected one if its plugin still offers it, else none. */
function activeTheme(
  store: Pick<IconThemeStore, 'getSettings'>,
  registry: IconThemeRegistry | null
): PluginIconThemeMetadata | null {
  const selected = store.getSettings().pluginIconTheme
  if (!selected || !registry) {
    return null
  }
  return registry.list().find((theme) => theme.id === selected) ?? null
}

/** An SVG as an image URL: drawn as an image it runs no script, whatever the theme's file holds. */
export function pluginIconImageUrl(svg: string): string {
  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`
}

/** The registration as frames and workers get it; the renderer's own copy keeps raw SVG text. */
export function toPluginIconTheme(theme: PluginIconThemeRegistration): PluginIconTheme {
  return {
    id: theme.id,
    label: theme.label,
    revision: theme.revision ?? '',
    images: theme.svgs.map(pluginIconImageUrl),
    icons: { ...theme.icons },
    fileNames: { ...theme.fileNames },
    fileExtensions: { ...theme.fileExtensions },
    folderNames: { ...theme.folderNames },
    folderNamesExpanded: { ...theme.folderNamesExpanded }
  }
}

export function createPluginIconThemeSource(
  store: Pick<IconThemeStore, 'getSettings'>,
  registry: () => IconThemeRegistry | null
): PluginIconThemeSource {
  // Why cached per revision: every panel of every plugin reads it on open, and encoding is per SVG.
  let cached: { key: string; theme: Promise<PluginIconTheme | null> } | null = null
  return {
    read: async () => {
      const themes = registry()
      const active = activeTheme(store, themes)
      if (!active || !themes) {
        return null
      }
      const key = `${active.id}\0${active.revision ?? ''}`
      if (cached?.key !== key) {
        const theme = themes
          .load(active.id)
          .then((loaded) => (loaded ? toPluginIconTheme(loaded) : null))
        cached = { key, theme }
        // A failed load must be retried by the next read, not remembered.
        theme.catch(() => {
          if (cached?.theme === theme) {
            cached = null
          }
        })
      }
      return cached.theme
    }
  }
}

/** The source `appearance.readIconTheme` reads, with `appearance.iconTheme.changed` emitted to
 *  `events` when the selection or the selected theme's revision changes. */
export function bindPluginIconTheme(
  store: IconThemeStore,
  registry: () => IconThemeRegistry | null,
  events: () => PluginEvents | null
): PluginIconThemeSource & { attach(): void; dispose(): void } {
  const source = createPluginIconThemeSource(store, registry)
  const signature = (): PluginIconThemeChanged => {
    const active = activeTheme(store, registry())
    return {
      id: active?.id ?? null,
      revision: active ? (active.revision ?? '') : null
    }
  }
  let last = JSON.stringify(signature())
  // Why guarded: these run inside settings and reconcile paths that must never fail for an event.
  const check = (): void => {
    try {
      const next = signature()
      const text = JSON.stringify(next)
      if (text === last) {
        return
      }
      last = text
      const target = events()
      if (target?.wantsEvent('appearance.iconTheme.changed')) {
        target.emitEvent('appearance.iconTheme.changed', next)
      }
    } catch (error) {
      console.warn('[plugins] failed to resolve the icon theme:', error)
    }
  }
  const stopSettings = store.onSettingsChanged(check)
  let stopEvents: (() => void) | undefined
  let attached = false
  return {
    read: source.read,
    /** Call once the plugin service exists: its reconciles change which themes there are. */
    attach: () => {
      if (attached) {
        return
      }
      attached = true
      stopEvents = events()?.onChanged(check)
      check()
    },
    /** The plugin system can stop and start again at runtime; each start binds anew. */
    dispose: () => {
      stopSettings()
      stopEvents?.()
    }
  }
}

type IconThemeService = PluginEvents & { contentPacks: { iconThemes: IconThemeRegistry } }

/** Startup's one-line binding: unbound by `rollbacks`, attached once the service exists. */
export function desktopIconTheme(
  store: IconThemeStore,
  core: { readonly pluginService: IconThemeService | null },
  rollbacks: (() => void)[]
): PluginIconThemeSource {
  const source = bindPluginIconTheme(
    store,
    () => core.pluginService?.contentPacks.iconThemes ?? null,
    () => core.pluginService
  )
  rollbacks.push(() => source.dispose())
  // Why a microtask: the caller builds the plugin service right after this, in the same turn.
  queueMicrotask(() => source.attach())
  return source
}
