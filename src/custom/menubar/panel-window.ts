import { app, BrowserWindow, screen, systemPreferences, type Rectangle } from 'electron'
import { PANEL_WIDTH, panelHtml, parsePanelAction, type PanelAction } from './panel-html'
import type { MenubarNotice, MenubarSnapshot } from './menubar-snapshot'

export type PanelState = Omit<MenubarSnapshot, 'notices'> & {
  notices: (MenubarNotice & { ago: string })[]
  voiceOn: boolean
  zoom: {
    size: number
    canUp: boolean
    canDown: boolean
    busy: boolean
    problem: string | null
  } | null
}

const GAP = 4
// Tray click right after blur-hide is the same click that closed the panel.
const REOPEN_GUARD_MS = 250

function contains(rect: Rectangle, point: { x: number; y: number }): boolean {
  return (
    point.x >= rect.x &&
    point.x < rect.x + rect.width &&
    point.y >= rect.y &&
    point.y < rect.y + rect.height
  )
}

export function createMenuBarPanel(onAction: (action: PanelAction) => void): {
  toggle: (anchor: Rectangle, state: PanelState) => void
  refresh: (state: PanelState) => void
  prepare: (state: PanelState) => void
  hide: () => void
  isVisible: () => boolean
  destroy: () => void
} {
  let win: BrowserWindow | null = null
  let loaded: Promise<void> | null = null
  let hiddenAt = 0
  let anchorRect: Rectangle | null = null

  const ensureWindow = (): BrowserWindow => {
    if (win && !win.isDestroyed()) {
      return win
    }
    const created = new BrowserWindow({
      width: PANEL_WIDTH,
      height: 200,
      show: false,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      hasShadow: true,
      // NSPanel: becomes key without activating Orca or raising its main window.
      type: 'panel',
      // A menu, not a window: Mission Control / App Exposé must not list it next to Orca's windows.
      hiddenInMissionControl: true,
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        spellcheck: false
      }
    })
    created.setAlwaysOnTop(true, 'pop-up-menu')
    // Without skipTransformProcessType Electron calls app.dock.hide(): Orca loses its menu bar and Space.
    created.setVisibleOnAllWorkspaces(true, {
      visibleOnFullScreen: true,
      skipTransformProcessType: true
    })
    created.webContents.setWindowOpenHandler(({ url }) => {
      const action = parsePanelAction(url)
      if (action) {
        onAction(action)
      }
      return { action: 'deny' }
    })
    created.webContents.on('will-navigate', (event) => event.preventDefault())
    created.on('blur', () => {
      // A press on our own status item resigns key first; leave closing to its click handler.
      if (anchorRect && contains(anchorRect, screen.getCursorScreenPoint())) {
        return
      }
      if (!created.isDestroyed() && created.isVisible()) {
        hiddenAt = Date.now()
        created.hide()
      }
    })
    // A menu closes when the person leaves it, as NSPopover's transient behavior does: another app, another Space.
    const dismiss = (): void => {
      if (!created.isDestroyed() && created.isVisible()) {
        hiddenAt = Date.now()
        created.hide()
      }
    }
    if (process.platform === 'darwin') {
      const spaceSub = systemPreferences.subscribeWorkspaceNotification(
        'NSWorkspaceActiveSpaceDidChangeNotification',
        dismiss
      )
      app.on('did-resign-active', dismiss)
      created.once('closed', () => {
        systemPreferences.unsubscribeWorkspaceNotification(spaceSub)
        app.off('did-resign-active', dismiss)
      })
    }
    loaded = created.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(panelHtml())}`)
    win = created
    return created
  }

  const render = async (state: PanelState): Promise<void> => {
    const target = ensureWindow()
    await loaded
    if (target.isDestroyed()) {
      return
    }
    const height: unknown = await target.webContents.executeJavaScript(
      `window.render(${JSON.stringify(state)})`
    )
    if (typeof height === 'number' && height > 0) {
      target.setBounds(
        anchorRect
          ? placeUnder(anchorRect, height)
          : { ...target.getBounds(), width: PANEL_WIDTH, height }
      )
    }
  }

  return {
    toggle: (anchor, state) => {
      const target = ensureWindow()
      if (target.isVisible()) {
        target.hide()
        return
      }
      if (Date.now() - hiddenAt < REOPEN_GUARD_MS) {
        return
      }
      anchorRect = anchor
      void render(state).then(() => {
        if (!target.isDestroyed()) {
          target.show()
          target.focus()
        }
      })
    },
    refresh: (state) => {
      if (win && !win.isDestroyed()) {
        void render(state)
      }
    },
    // QA: load and paint hidden so CDP can drive and screenshot it without showing a window.
    prepare: (state) => void render(state),
    hide: () => {
      if (win && !win.isDestroyed() && win.isVisible()) {
        win.hide()
      }
    },
    isVisible: () => Boolean(win && !win.isDestroyed() && win.isVisible()),
    destroy: () => {
      if (win && !win.isDestroyed()) {
        win.destroy()
      }
      win = null
      loaded = null
    }
  }
}

function placeUnder(anchor: Rectangle, height: number): Rectangle {
  const { workArea } = screen.getDisplayNearestPoint({ x: anchor.x, y: anchor.y })
  const centered = Math.round(anchor.x + anchor.width / 2 - PANEL_WIDTH / 2)
  const x = Math.min(
    Math.max(centered, workArea.x + GAP),
    workArea.x + workArea.width - PANEL_WIDTH - GAP
  )
  const y = Math.max(anchor.y + anchor.height + GAP, workArea.y + GAP)
  return { x, y, width: PANEL_WIDTH, height: Math.min(height, workArea.height - GAP * 2) }
}
