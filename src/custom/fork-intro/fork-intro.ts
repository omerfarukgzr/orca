// The one-time introduction a published fork package opens with. Builds made with build-local.sh never show it.
import { useEffect, useState } from 'react'
import { isWebClientLocation } from '@/app-shell/platform/web-client-location'
import { appStoreActions } from '@/store/actions'
import { useAppStore } from '@/store/index'
import type { GlobalSettings } from '../../shared/settings/global-settings-types'
import { isForkRelease } from '../fork-release/fork-release'
import { PROJECT_VIEW_SETTING } from '../project-view/project-view-model'
import { customFeatureSwitchUpdates } from '../settings-hub/feature-switches'

const SEEN_KEY = 'orca.custom.fork-intro.seen'
const FORK_INTRO_TIP_ID = 'fork-intro'

/** 'unknown' until this build's version is read; Orca's own tips wait for the answer. */
export type ForkIntroState = 'unknown' | 'due' | 'none'

function isSeen(): boolean {
  return globalThis.localStorage?.getItem(SEEN_KEY) === '1'
}

export function useForkIntroState(): ForkIntroState {
  const [state, setState] = useState<ForkIntroState>(() =>
    isWebClientLocation() || isSeen() ? 'none' : 'unknown'
  )
  useEffect(() => {
    if (state !== 'unknown') {
      return
    }
    let cancelled = false
    void window.api.updater
      .getVersion()
      .then((version) => isForkRelease(version))
      .catch(() => false)
      .then((due) => {
        if (!cancelled) {
          setState(due ? 'due' : 'none')
        }
      })
    return () => {
      cancelled = true
    }
  }, [state])
  return state
}

/** Every feature comes on, but the project view also needs its own older setting, which a new profile lacks. */
function turnOnProjectView(): void {
  const settings = useAppStore.getState().settings
  if (settings && Reflect.get(settings, PROJECT_VIEW_SETTING) === undefined) {
    const updates: Partial<GlobalSettings> = customFeatureSwitchUpdates(
      'project-view',
      true,
      settings
    )
    void appStoreActions.updateSettings(updates)
  }
}

/** Opens in the slot of Orca's own tips, so tours and other notices wait for it as they do for a tip. */
export function openForkIntro(): void {
  // Marked when shown, as Orca marks its tips: a crash before it is closed cannot repeat it.
  globalThis.localStorage?.setItem(SEEN_KEY, '1')
  turnOnProjectView()
  appStoreActions.openModal('feature-tips', { tipId: FORK_INTRO_TIP_ID })
}

export function isForkIntroModal(activeModal: string, modalData: Record<string, unknown>): boolean {
  return activeModal === 'feature-tips' && modalData.tipId === FORK_INTRO_TIP_ID
}
