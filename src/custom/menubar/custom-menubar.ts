import { nativeTheme, Tray, type NativeImage } from 'electron'
import type { NativeSettingsProjection } from '../../main/core-desktop/native-settings-projection'
import type { GlobalSettings } from '../../shared/settings/global-settings-types'
import { createMacMenuBarImage, stampMacDevBadge } from '../../main/tray/mac-menu-bar-image'
import { deferAppKitSceneMutation } from '../../main/window/desktop-integration/appkit-scene-mutation'
import {
  openSettingsFromSystemMenu,
  quitFromSystemTray,
  showMainWindowFromTray
} from '../../main/startup/main-window/main-window-actions'
import { mainProcessState } from '../../main/startup/main-process-state'
import { createMenuBarPanel, type PanelState } from './panel-window'
import type { PanelAction } from './panel-html'
import { isVoiceModeOn, setVoiceMode } from './voice-mode'
import {
  EMPTY_SNAPSHOT,
  MENUBAR_BRIDGE_KEY,
  noticeAgo,
  type MenubarSnapshot
} from './menubar-snapshot'
import { menuBarImage } from './tray-image'
import { CUSTOM_FEATURES_SETTING, isCustomFeatureEnabled } from '../features'

/** Renderer toggle writes this key next to Orca's own `showMenuBarIcon` (off while ours is on). */
export const CUSTOM_MENU_BAR_SETTING = 'customMenuBar'

/** Never next to Orca's own icon: if that one is switched back on, ours steps aside. */
export function isCustomMenuBarEnabled(settings: Readonly<GlobalSettings>): boolean {
  const value: unknown = Reflect.get(settings, CUSTOM_MENU_BAR_SETTING)
  return (
    value === true &&
    settings.showMenuBarIcon === false &&
    isCustomFeatureEnabled('custom-menubar', settings)
  )
}

// One small read of the renderer's store; cheap enough to poll for the dot and the open panel.
const POLL_MS = 2000

let tray: Tray | null = null
let baseImage: NativeImage | null = null
let snapshot: MenubarSnapshot = EMPTY_SNAPSHOT
let snapshotKey = ''
let pollTimer: ReturnType<typeof setInterval> | null = null
const panel = createMenuBarPanel(handleAction)
let settingsSource: NativeSettingsProjection | null = null

// Orca's own terminal font size (Settings › Terminal), the same bounds its ⌘+/⌘− zoom uses.
const MIN_FONT = 8
const MAX_FONT = 32

function fontSize(): number {
  return settingsSource?.getSettings().terminalFontSize ?? 14
}

function zoomView(): PanelState['zoom'] {
  const size = fontSize()
  return { size, canUp: size < MAX_FONT, canDown: size > MIN_FONT, busy: false, problem: null }
}

function readState(): PanelState {
  return {
    ...snapshot,
    notices: snapshot.notices.map((n) => ({ ...n, ago: noticeAgo(n.since, Date.now()) })),
    voiceOn: isVoiceModeOn(),
    zoom: zoomView()
  }
}

function applyImage(): void {
  if (tray && !tray.isDestroyed() && baseImage) {
    tray.setImage(menuBarImage(baseImage, snapshot.notices.length > 0))
  }
}

/** Runs `window.__orcaCustomMenubar.<call>` in the main window; null while it has no renderer. */
async function callBridge(call: string): Promise<unknown> {
  const win = mainProcessState.mainWindow
  if (!win || win.isDestroyed() || win.webContents.isLoading()) {
    return null
  }
  return win.webContents
    .executeJavaScript(`window.${MENUBAR_BRIDGE_KEY}?.${call} ?? null`)
    .catch(() => null)
}

async function poll(): Promise<void> {
  const next = ((await callBridge('snapshot()')) as MenubarSnapshot | null) ?? EMPTY_SNAPSHOT
  const key = JSON.stringify(next)
  if (key === snapshotKey) {
    return
  }
  const dotChanged = next.notices.length > 0 !== snapshot.notices.length > 0
  snapshot = next
  snapshotKey = key
  if (dotChanged) {
    deferAppKitSceneMutation(applyImage)
  }
  panel.refresh(readState())
}

function noticeCall(verb: 'open' | 'clear', key: string): string | null {
  const notice = snapshot.notices.find((n) => n.key === key)
  return notice
    ? `${verb}(${JSON.stringify(notice.worktreeId)}, ${JSON.stringify(notice.tabId)})`
    : null
}

function handleAction(action: PanelAction): void {
  switch (action.kind) {
    case 'voice':
      setVoiceMode(action.on)
      panel.refresh(readState())
      return
    case 'settings':
      panel.hide()
      openSettingsFromSystemMenu()
      return
    case 'quit':
      panel.hide()
      quitFromSystemTray()
      return
    case 'open': {
      panel.hide()
      showMainWindowFromTray()
      const call = noticeCall('open', action.key)
      if (call) {
        void callBridge(call).finally(poll)
      }
      return
    }
    case 'clear': {
      const call = noticeCall('clear', action.key)
      if (call) {
        void callBridge(call).finally(poll)
      }
      return
    }
    case 'clear-all':
      void callBridge('clearAll()').finally(poll)
      return
    case 'zoom': {
      const next = Math.min(MAX_FONT, Math.max(MIN_FONT, fontSize() + action.delta))
      void callBridge(`setTerminalFontSize(${next})`)
      return
    }
    case 'close':
      panel.hide()
  }
}

function showTray(): void {
  if (tray && !tray.isDestroyed()) {
    return
  }
  const plain = createMacMenuBarImage()
  if (!plain) {
    return
  }
  // Same DEV badge as Orca's own icon so a dev instance never looks like the installed app.
  baseImage = mainProcessState.devInstanceIdentity?.isDev ? stampMacDevBadge(plain) : plain
  tray = new Tray(menuBarImage(baseImage, snapshot.notices.length > 0))
  tray.setToolTip('Orca')
  pollTimer = setInterval(() => void poll(), POLL_MS)
  void poll()
  nativeTheme.on('updated', applyImage)
  const open = (): void => {
    if (tray && !tray.isDestroyed()) {
      panel.toggle(tray.getBounds(), readState())
    }
  }
  tray.on('click', open)
  tray.on('right-click', open)
  if (process.env.ORCA_CUSTOM_MENUBAR_QA === '1') {
    panel.prepare(readState())
  }
}

function hideTray(): void {
  if (pollTimer) {
    clearInterval(pollTimer)
    pollTimer = null
  }
  nativeTheme.off('updated', applyImage)
  snapshot = EMPTY_SNAPSHOT
  snapshotKey = ''
  panel.destroy()
  if (tray && !tray.isDestroyed()) {
    tray.destroy()
  }
  tray = null
}

function apply(enabled: boolean): void {
  // Native status-item writes must leave the current AppKit callback (see appkit-scene-mutation).
  deferAppKitSceneMutation(() => {
    if (enabled && !mainProcessState.isQuitting) {
      showTray()
    } else {
      hideTray()
    }
  })
}

export function startCustomMenuBar(settings: NativeSettingsProjection): void {
  if (process.platform !== 'darwin' || mainProcessState.isServeMode) {
    return
  }
  settingsSource = settings
  apply(isCustomMenuBarEnabled(settings.getSettings()))
  settings.onSettingsChanged((updates, current) => {
    if ('terminalFontSize' in updates && tray) {
      panel.refresh(readState())
    }
    if (
      CUSTOM_MENU_BAR_SETTING in updates ||
      'showMenuBarIcon' in updates ||
      CUSTOM_FEATURES_SETTING in updates
    ) {
      apply(isCustomMenuBarEnabled(current))
    }
  })
}
