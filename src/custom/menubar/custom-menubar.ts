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
import {
  openNotificationClickRoute,
  resolveNotificationClickRoute
} from '../../main/ipc/notifications/notification-click-route'
import { createMenuBarPanel, type PanelState } from './panel-window'
import type { PanelAction } from './panel-html'
import { isVoiceModeOn, setVoiceMode } from './voice-mode'
import { listUnreadWorkspaces, type UnreadWorkspace } from './unread'
import { menuBarImage } from './tray-image'
import { createZoomEngine } from './zoom/zoom-engine'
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

// In-memory meta reads only; cheap enough to poll for the dot and the open panel.
const UNREAD_POLL_MS = 2000

let tray: Tray | null = null
let baseImage: NativeImage | null = null
let unread: UnreadWorkspace[] = []
let unreadKey = ''
let pollTimer: ReturnType<typeof setInterval> | null = null
const panel = createMenuBarPanel(handleAction)
const zoom = createZoomEngine(() => panel.refresh(readState()))

function readState(): PanelState {
  return {
    subtitle: unread.length > 0 ? `${unread.length} okunmamış` : 'Menü çubuğu',
    voiceOn: isVoiceModeOn(),
    unread: unread.map(({ id, name, repo }) => ({ id, name, repo })),
    zoom: zoom.view()
  }
}

function applyImage(): void {
  if (tray && !tray.isDestroyed() && baseImage) {
    tray.setImage(menuBarImage(baseImage, unread.length > 0))
  }
}

function pollUnread(): void {
  const next = listUnreadWorkspaces(mainProcessState.store)
  const key = next.map((u) => `${u.id}|${u.name}|${u.repo}`).join('\n')
  if (key === unreadKey) {
    return
  }
  const dotChanged = next.length > 0 !== unread.length > 0
  unread = next
  unreadKey = key
  if (dotChanged) {
    deferAppKitSceneMutation(applyImage)
  }
  panel.refresh(readState())
}

function openWorkspace(id: string): void {
  panel.hide()
  const target = unread.find((u) => u.id === id)
  const route = target?.repoId ? resolveNotificationClickRoute(id, undefined, false) : null
  if (route) {
    openNotificationClickRoute(route)
  } else {
    showMainWindowFromTray()
  }
  const selector = target?.repoId === null ? `folder:${id}` : `id:${id}`
  void mainProcessState.core.runtime
    ?.updateManagedWorktreeMeta(selector, { isUnread: false }, undefined)
    .catch((error: unknown) => console.warn('[custom-menubar] mark read failed', error))
    .finally(pollUnread)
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
    case 'open-worktree':
      openWorkspace(action.worktreeId)
      return
    case 'zoom':
      zoom.step(action.delta)
      return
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
  unread = listUnreadWorkspaces(mainProcessState.store)
  tray = new Tray(menuBarImage(baseImage, unread.length > 0))
  tray.setToolTip('Orca')
  pollTimer = setInterval(pollUnread, UNREAD_POLL_MS)
  nativeTheme.on('updated', applyImage)
  zoom.start()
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
  zoom.stop()
  unread = []
  unreadKey = ''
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
  apply(isCustomMenuBarEnabled(settings.getSettings()))
  settings.onSettingsChanged((updates, current) => {
    if (
      CUSTOM_MENU_BAR_SETTING in updates ||
      'showMenuBarIcon' in updates ||
      CUSTOM_FEATURES_SETTING in updates
    ) {
      apply(isCustomMenuBarEnabled(current))
    }
  })
}
