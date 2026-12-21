import { app } from 'electron'
import { bridgeCopyError, syncBridgeCopy } from './bridge-extension-path'
import { customLog } from '../event-log/custom-log'
import { isCustomFeatureEnabled } from '../features'
import { chromeCookieFiles, knownClaudeAccounts } from './chrome-cookie-store'
import {
  askExtension,
  closeExtensionLink,
  connectedBridgeVersion,
  ensureExtensionLink,
  isExtensionConnected,
  isExtensionLinkOpen,
  onBridgeChange,
  onExtensionHello,
  waitForExtension
} from './chrome-ext-link'
import { chromeConsentOpen, pressChromeLoginButtons } from './chrome-extension-login'
import { createChromeFollow } from './chrome-follow'
import { bridgeChanged, registerClaudeChromeNote, setClaudeChromeNote } from './chrome-note'
import type { ClaudeChromeBridge } from './chrome-note-types'
import { bridgeState } from './chrome-switch-plan'

// The real Chrome follow: chrome-follow.ts's flow wired to the bridge's port, Orca's cookie files,
// AppleScript and the account menu's note.

const SETTING_POLL_MS = 5_000

// Only an installed Orca: a dev copy must never take the bridge's port or touch the real Chrome session.
function enabled(): boolean {
  return (
    process.platform === 'darwin' &&
    app.isPackaged &&
    !process.env.CLAUDE_CONFIG_DIR &&
    !process.env.ORCA_DEV_USER_DATA_PATH &&
    isCustomFeatureEnabled('claude-chrome-follow')
  )
}

let activeAccount: () => string | null = () => null

const chromeFollow = createChromeFollow({
  enabled,
  activeAccount: () => activeAccount(),
  known: knownClaudeAccounts,
  link: {
    ensure: ensureExtensionLink,
    waitFor: waitForExtension,
    ask: askExtension,
    connected: isExtensionConnected,
    isOpen: isExtensionLinkOpen,
    close: closeExtensionLink
  },
  store: {
    load: chromeCookieFiles.load,
    save: chromeCookieFiles.save,
    readBound: () => chromeCookieFiles.readMarker('bound'),
    writeBound: (id) => chromeCookieFiles.writeMarker('bound', id),
    readPending: () => chromeCookieFiles.readMarker('pending'),
    writePending: (id) => chromeCookieFiles.writeMarker('pending', id)
  },
  login: { press: pressChromeLoginButtons, consentOpen: chromeConsentOpen },
  note: setClaudeChromeNote,
  log: (event, data) => customLog('claude-account-switch', event, data),
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  now: () => Date.now()
})

/** Called after every switch Orca makes; Claude Code's switch never waits for it. */
export function followClaudeChrome(): void {
  chromeFollow.follow()
}

/** The accounts settings' row: a bridge that ever said hello here is installed, even with Chrome closed. */
function readBridge(): ClaudeChromeBridge {
  const version = connectedBridgeVersion()
  return {
    state: bridgeState(
      isExtensionConnected(),
      version,
      chromeCookieFiles.readMarker('bridge-seen') !== null
    ),
    version,
    copyError: bridgeCopyError()
  }
}

/** Listens for the bridge at launch; a switch left pending is taken up when it says hello. */
export function installClaudeChromeFollow(active: () => string | null): void {
  activeAccount = active
  registerClaudeChromeNote(readBridge)
  if (process.platform === 'darwin' && isCustomFeatureEnabled('claude-chrome-follow')) {
    void syncBridgeCopy().then((error) => {
      if (error) {
        customLog('claude-account-switch', 'chrome_bridge_copy_failed', { error })
      }
      bridgeChanged()
    })
  }
  chromeFollow.followSetting()
  setInterval(chromeFollow.followSetting, SETTING_POLL_MS).unref?.()
  onExtensionHello(() => {
    const version = connectedBridgeVersion()
    if (version !== null && chromeCookieFiles.readMarker('bridge-seen') !== version) {
      chromeCookieFiles.writeMarker('bridge-seen', version)
    }
    chromeFollow.hello()
  })
  onBridgeChange(bridgeChanged)
}
