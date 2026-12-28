// Fork: pressing the open tab's icon in the side activity bar folds the panel away and leaves the icons.
import { useEffect } from 'react'
import { create } from 'zustand'
import { useAppStore } from '@/store/index'
import { appStoreActions } from '@/store/actions'
import type { AppState } from '@/store/types'
import type { ActiveRightSidebarTab } from '../../shared/ui-chrome/ui-chrome-types'
import { isCustomFeatureEnabled } from '../features'

const STORAGE_KEY = 'orca.custom.rightPanelFolded'

type RightPanelFoldState = { folded: boolean; setFolded: (folded: boolean) => void }

const useRightPanelFoldStore = create<RightPanelFoldState>((set, get) => ({
  folded: globalThis.localStorage?.getItem(STORAGE_KEY) === '1',
  setFolded: (folded) => {
    if (get().folded === folded) {
      return
    }
    globalThis.localStorage?.setItem(STORAGE_KEY, folded ? '1' : '0')
    set({ folded })
  }
}))

function canFold(state: AppState): boolean {
  return (
    state.activityBarPosition === 'side' &&
    isCustomFeatureEnabled('right-panel-fold', state.settings)
  )
}

/** The panel is closed but its icons stay on screen. */
export function useRightPanelFolded(): boolean {
  const folded = useRightPanelFoldStore((s) => s.folded)
  return useAppStore((s) => folded && !s.rightSidebarOpen && canFold(s))
}

/** However the panel opens, its fold ends, so the window's own toggle still hides the icons too. */
export function useRightPanelFoldReset(rightSidebarOpen: boolean): void {
  useEffect(() => {
    if (rightSidebarOpen) {
      useRightPanelFoldStore.getState().setFolded(false)
    }
  }, [rightSidebarOpen])
}

/** Folds when `tab` is the one on screen; otherwise shows it, opening a folded panel. */
export function pressRightPanelIcon(
  tab: ActiveRightSidebarTab,
  shownTab: ActiveRightSidebarTab,
  select: () => void
): void {
  const state = useAppStore.getState()
  if (state.rightSidebarOpen && tab === shownTab && canFold(state)) {
    useRightPanelFoldStore.getState().setFolded(true)
    appStoreActions.setRightSidebarOpen(false)
    return
  }
  select()
  appStoreActions.setRightSidebarOpen(true)
}
