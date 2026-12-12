import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { PLUGIN_ICON_THEME_MAX_SVGS } from '../artifacts/plugin-icon-theme-artifact'
import { ALL_SURFACES, spec } from './plugin-host-method-spec'

/** Release floor for host API 1.11 (`appearance.readIconTheme`, `appearance.iconTheme.changed`),
 *  for plugins that require it in `engines.orca` instead of checking `host.has`; the next release
 *  after 1.4.305. Not a stock-release claim: this method is the fork's (`custom` branch). */
export const PLUGIN_HOST_API_1_11_SINCE = '1.4.306'

/** An icon as a `data:image/svg+xml;base64,` URL: 64 KiB of SVG is at most 87,382 base64 chars. */
export const PLUGIN_ICON_THEME_IMAGE_MAX_LENGTH = 26 + 87_384
const imageSchema = lazyZodSchema(() =>
  z
    .string()
    .max(PLUGIN_ICON_THEME_IMAGE_MAX_LENGTH)
    .regex(/^data:image\/svg\+xml;base64,[A-Za-z0-9+/]*={0,2}$/)
)
const imageIndexSchema = lazyZodSchema(() =>
  z
    .number()
    .int()
    .min(0)
    .max(PLUGIN_ICON_THEME_MAX_SVGS - 1)
)
const nameMapSchema = lazyZodSchema(() => z.record(z.string().max(128), imageIndexSchema))

/** What `appearance.readIconTheme` answers when a plugin icon theme is selected. Null when Orca
 *  draws its own icons (none selected, or the selected theme's plugin is off). */
export const pluginIconThemeSchema = lazyZodSchema(() =>
  z
    .object({
      /** The selected theme, as Settings > Appearance lists it. */
      id: z.string().min(1).max(256),
      label: z.string().max(256),
      /** Changes when the theme's mappings or SVGs change. */
      revision: z.string().max(128),
      /** Each distinct icon once; every map below points into this list. Draw them as images
       *  (`<img>` or a CSS background), never inline: an image's SVG runs no script. */
      images: z.array(imageSchema).max(PLUGIN_ICON_THEME_MAX_SVGS),
      /** Fallback icons: `file`, `folder`, `folder-open`. */
      icons: z.partialRecord(z.enum(['file', 'folder', 'folder-open']), imageIndexSchema),
      /** Lower-case keys. Orca's own lookup: exact file name, then the longest dotted extension
       *  (`d.ts` before `ts`), then `icons.file`. A folder: when open `folderNamesExpanded`, then
       *  `icons['folder-open']`; then `folderNames`, then `icons.folder`. */
      fileNames: nameMapSchema,
      fileExtensions: nameMapSchema,
      folderNames: nameMapSchema,
      folderNamesExpanded: nameMapSchema
    })
    .strict()
    .refine(
      (theme) =>
        [
          ...Object.values(theme.icons),
          ...Object.values(theme.fileNames),
          ...Object.values(theme.fileExtensions),
          ...Object.values(theme.folderNames),
          ...Object.values(theme.folderNamesExpanded)
        ].every((index) => index === undefined || index < theme.images.length),
      'icon index outside images'
    )
)

export type PluginIconTheme = z.infer<typeof pluginIconThemeSchema>

/** What `appearance.iconTheme.changed` carries: which theme is in use now; read it again for its icons. */
export const pluginIconThemeChangedSchema = lazyZodSchema(() =>
  z
    .object({
      /** Null: Orca's own icons. */
      id: z.string().min(1).max(256).nullable(),
      revision: z.string().max(128).nullable()
    })
    .strict()
)

export type PluginIconThemeChanged = z.infer<typeof pluginIconThemeChangedSchema>

/** Read-only and non-sensitive like the design tokens frames already get, so no capability;
 *  spread into the host API table. */
export const PLUGIN_ICON_THEME_API = {
  'appearance.readIconTheme': spec({
    summary:
      "The file and folder icons of the icon theme selected in Settings > Appearance, as SVG data URLs with Orca's name maps; null when Orca draws its own icons. `appearance.iconTheme.changed` reports each change after.",
    since: 11,
    scope: 'desktop',
    capability: null,
    mutation: false,
    surfaces: ALL_SURFACES,
    params: z.strictObject({}).optional(),
    result: lazyZodSchema(() => pluginIconThemeSchema.nullable())
  })
}
