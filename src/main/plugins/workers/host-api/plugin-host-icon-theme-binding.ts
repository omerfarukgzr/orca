import { PLUGIN_HOST_API } from '../../../../shared/plugins/workers/plugin-host-api'
import { bind, type BoundPluginHostMethod } from './plugin-host-method-bind'
import { PluginHostCallError } from './plugin-host-call-scope'

export const PLUGIN_ICON_THEME_HANDLERS = {
  'appearance.readIconTheme': bind(
    PLUGIN_HOST_API['appearance.readIconTheme'],
    async (_params, { services }) => {
      if (!services.iconTheme) {
        throw new PluginHostCallError('unavailable', 'icon themes are unavailable on this host')
      }
      return services.iconTheme.read()
    }
  )
} satisfies Record<string, BoundPluginHostMethod>
