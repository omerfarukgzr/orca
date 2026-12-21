import type { NativeSettingsProjection } from '../core-desktop/native-settings-projection'
import type { MainThreadHangWatchdogHandle } from '../hang-watchdog/main-thread-hang-watchdog'
import { writeHttp1CompatibilityMarker } from './network-compatibility/http1-compatibility-marker'
import { syncMacMenuBarIcon } from './main-window/main-window-actions'
import { loadBrowserHub } from '../browser/hub/browser-hub-loader'
import { startCustomMenuBar } from '../../custom/menubar/custom-menubar' // CUSTOM-HOOK: custom-menubar
import { setCustomSettingsSource } from '../../custom/features' // CUSTOM-HOOK: settings-hub
import { followEventLogSettings } from '../../custom/event-log/main' // CUSTOM-HOOK: event-log
import { startRelayResumeStore } from '../../custom/relay-resume/main' // CUSTOM-HOOK: desktop-relay-pairing
import { isOrcaMenuBarIconShown, touchesMenuBarOwner } from '../../custom/menubar/menubar-owner' // CUSTOM-HOOK: custom-menubar

/** Main's native effects of settings changes: the pre-ready HTTP/1 marker, extensions and menu-bar icon. */
export function followNativeSettingChanges(
  nativeSettings: NativeSettingsProjection,
  options: {
    canonicalUserDataPath: string
    profileId: string
    hangWatchdog: MainThreadHangWatchdogHandle | null
  }
): void {
  setCustomSettingsSource(() => nativeSettings.getSettings()) // CUSTOM-HOOK: settings-hub
  startCustomMenuBar(nativeSettings) // CUSTOM-HOOK: custom-menubar
  followEventLogSettings(nativeSettings) // CUSTOM-HOOK: event-log
  startRelayResumeStore() // CUSTOM-HOOK: desktop-relay-pairing
  nativeSettings.onSettingsChanged((updates, settings) => {
    if ('electronHttp1CompatibilityMode' in updates) {
      writeHttp1CompatibilityMarker(
        options.canonicalUserDataPath,
        settings.electronHttp1CompatibilityMode === true,
        options.profileId
      )
    }
    if ('browserExtensionsEnabled' in updates) {
      const enabled = settings.browserExtensionsEnabled !== false
      // Extension sessions attach to the hub's browser profiles.
      void Promise.all([
        import('../browser/extensions/browser-extension-startup'),
        loadBrowserHub()
      ])
        .then(([{ switchBrowserExtensionSupport }]) => switchBrowserExtensionSupport(enabled))
        .catch((error: unknown) =>
          console.warn('[browser-extensions] Could not switch browser extension support:', error)
        )
    }
    if ('showMenuBarIcon' in updates) {
      options.hangWatchdog?.setMenuBarIconSetting(settings.showMenuBarIcon !== false)
    }
    // CUSTOM-HOOK: custom-menubar — Orca's icon comes back while ours is set up but not running.
    if (touchesMenuBarOwner(updates)) {
      // Store owns settings mutations; sync every menu-bar toggle through this listener.
      syncMacMenuBarIcon(isOrcaMenuBarIconShown(settings))
    }
  })
}
