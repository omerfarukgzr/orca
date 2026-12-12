import { describe, expect, it, vi } from 'vitest'
import type {
  PluginIconThemeMetadata,
  PluginIconThemeRegistration
} from '../../../shared/plugins/artifacts/plugin-icon-theme-artifact'
import {
  PLUGIN_HOST_API,
  pluginFrameMethodsFor,
  pluginHostApiMinorFor
} from '../../../shared/plugins/workers/plugin-host-api'
import { PLUGIN_EVENT_PAYLOAD_SCHEMAS } from '../../../shared/plugins/events/plugin-events'
import {
  PLUGIN_EVENT_CAPABILITY,
  PLUGIN_EVENT_NAMES
} from '../../../shared/plugins/contributions/plugin-event-contribution'
import { bindPluginIconTheme, createPluginIconThemeSource } from './plugin-icon-theme-source'

const TS_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" fill="#3178c6"/></svg>'
const FILE_SVG = '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0h4v4H0z" fill="#888"/></svg>'

function registration(id: `plugin:${string}`, revision: string): PluginIconThemeRegistration {
  return {
    id,
    pluginKey: 'local.ikon-temasi',
    label: 'JetBrains',
    revision,
    svgs: [FILE_SVG, TS_SVG],
    icons: { file: 0 },
    fileNames: {},
    fileExtensions: { ts: 1, 'd.ts': 1 },
    folderNames: {},
    folderNamesExpanded: {}
  }
}

function fakeRegistry(themes: PluginIconThemeRegistration[]) {
  const state = { themes }
  return {
    state,
    load: vi.fn(async (id: string) => state.themes.find((theme) => theme.id === id) ?? null),
    list: (): PluginIconThemeMetadata[] =>
      state.themes.map(({ id, pluginKey, label, revision }) => ({
        id,
        pluginKey,
        label,
        revision
      }))
  }
}

function fakeStore(selected: `plugin:${string}` | null) {
  const listeners = new Set<() => void>()
  const settings = { pluginIconTheme: selected }
  return {
    settings,
    getSettings: () => settings,
    onSettingsChanged: (listener: () => void) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    select(id: `plugin:${string}` | null) {
      settings.pluginIconTheme = id
      listeners.forEach((listener) => listener())
    }
  }
}

const JETBRAINS = 'plugin:local.ikon-temasi/jetbrains' as const
const MATERIAL = 'plugin:local.ikon-temasi/material' as const
const readResult = PLUGIN_HOST_API['appearance.readIconTheme'].result

describe('appearance.readIconTheme', () => {
  it('is offered to workers, panels and editors without a capability', () => {
    const spec = PLUGIN_HOST_API['appearance.readIconTheme']
    expect(spec.capability).toBeNull()
    expect(spec.mutation).toBe(false)
    expect(pluginFrameMethodsFor('panel', true)).toContain('appearance.readIconTheme')
    expect(pluginFrameMethodsFor('panel', false)).toContain('appearance.readIconTheme')
    expect(pluginHostApiMinorFor(pluginFrameMethodsFor('panel', true))).toBe(11)
  })

  it('answers null while Orca draws its own icons', async () => {
    const registry = fakeRegistry([registration(JETBRAINS, 'r1')])
    expect(await createPluginIconThemeSource(fakeStore(null), () => registry).read()).toBeNull()
    expect(registry.load).not.toHaveBeenCalled()
  })

  it('answers null when the selected theme is no longer offered', async () => {
    const registry = fakeRegistry([])
    expect(
      await createPluginIconThemeSource(fakeStore(JETBRAINS), () => registry).read()
    ).toBeNull()
    expect(await createPluginIconThemeSource(fakeStore(JETBRAINS), () => null).read()).toBeNull()
  })

  it('gives each SVG once as a base64 data URL with the maps pointing into them', async () => {
    const registry = fakeRegistry([registration(JETBRAINS, 'r1')])
    const theme = await createPluginIconThemeSource(fakeStore(JETBRAINS), () => registry).read()
    expect(theme).toMatchObject({
      id: JETBRAINS,
      label: 'JetBrains',
      revision: 'r1',
      icons: { file: 0 },
      fileExtensions: { ts: 1, 'd.ts': 1 }
    })
    expect(theme?.images).toHaveLength(2)
    const [prefix, data] = theme!.images[1]!.split(',')
    expect(prefix).toBe('data:image/svg+xml;base64')
    expect(Buffer.from(data!, 'base64').toString('utf8')).toBe(TS_SVG)
    expect(readResult.safeParse(theme).success).toBe(true)
    expect(readResult.safeParse(null).success).toBe(true)
  })

  it('refuses a result whose map points past its images, or an image that is not a data URL', () => {
    const base = {
      id: JETBRAINS,
      label: 'x',
      revision: 'r',
      images: ['data:image/svg+xml;base64,PHN2Zy8+'],
      icons: {},
      fileNames: {},
      fileExtensions: { ts: 1 },
      folderNames: {},
      folderNamesExpanded: {}
    }
    expect(readResult.safeParse(base).success).toBe(false)
    expect(
      readResult.safeParse({
        ...base,
        fileExtensions: {},
        images: ['file:///Users/x/icon.svg']
      }).success
    ).toBe(false)
  })

  it('encodes a revision once and reloads when the revision changes', async () => {
    const registry = fakeRegistry([registration(JETBRAINS, 'r1')])
    const source = createPluginIconThemeSource(fakeStore(JETBRAINS), () => registry)
    await source.read()
    await source.read()
    expect(registry.load).toHaveBeenCalledTimes(1)
    registry.state.themes = [registration(JETBRAINS, 'r2')]
    expect((await source.read())?.revision).toBe('r2')
    expect(registry.load).toHaveBeenCalledTimes(2)
  })
})

describe('appearance.iconTheme.changed', () => {
  it('is an event any approved plugin may hear', () => {
    expect(PLUGIN_EVENT_NAMES).toContain('appearance.iconTheme.changed')
    expect(PLUGIN_EVENT_CAPABILITY['appearance.iconTheme.changed']).toBeNull()
    const payload = PLUGIN_EVENT_PAYLOAD_SCHEMAS['appearance.iconTheme.changed']
    expect(payload.safeParse({ id: null, revision: null }).success).toBe(true)
  })

  function bound(selected: `plugin:${string}` | null, wants = true) {
    const store = fakeStore(selected)
    const registry = fakeRegistry([registration(JETBRAINS, 'r1'), registration(MATERIAL, 'm1')])
    const reconciled = new Set<() => void>()
    const events = {
      emitEvent: vi.fn(),
      wantsEvent: vi.fn(() => wants),
      onChanged: (listener: () => void) => {
        reconciled.add(listener)
        return () => reconciled.delete(listener)
      }
    }
    const source = bindPluginIconTheme(
      store,
      () => registry,
      () => events
    )
    source.attach()
    const reconcile = () => reconciled.forEach((listener) => listener())
    return { store, registry, events, reconcile }
  }

  it('fires when another theme is selected, and when Orca returns to its own icons', () => {
    const { store, events } = bound(JETBRAINS)
    store.select(MATERIAL)
    store.select(null)
    expect(events.emitEvent.mock.calls).toEqual([
      ['appearance.iconTheme.changed', { id: MATERIAL, revision: 'm1' }],
      ['appearance.iconTheme.changed', { id: null, revision: null }]
    ])
  })

  it('stays quiet for a settings write that leaves the theme as it was', () => {
    const { store, events } = bound(JETBRAINS)
    store.select(JETBRAINS)
    expect(events.emitEvent).not.toHaveBeenCalled()
  })

  it("fires when the selected theme's content changes or its plugin goes away", () => {
    const { registry, events, reconcile } = bound(JETBRAINS)
    registry.state.themes = [registration(JETBRAINS, 'r2')]
    reconcile()
    registry.state.themes = []
    reconcile()
    expect(events.emitEvent.mock.calls).toEqual([
      ['appearance.iconTheme.changed', { id: JETBRAINS, revision: 'r2' }],
      ['appearance.iconTheme.changed', { id: null, revision: null }]
    ])
  })

  it('emits nothing while no plugin listens', () => {
    const { store, events } = bound(JETBRAINS, false)
    store.select(MATERIAL)
    expect(events.emitEvent).not.toHaveBeenCalled()
  })
})
