// Host side, renderer: sends this window's own rows to main, for paired Orcas that look at this machine.
import { useAppStore } from '@/store/index'
import type { AppState } from '@/store/types'
import { subscribeAgentPages } from '../agent-pages/agent-pages-store'
import { subscribeHandoffLinks } from '../handoff-links/handoff-links-live'
import { applyBundleEdit } from '../tab-bundle/bundle-order'
import { useBundleStore } from '../tab-bundle/bundle-store'
import { isPairedRow, localRowFacts } from './row-facts'
import type { HostMenu } from './types'

/** Every tab this machine runs; a paired Orca's tabs are that Orca's to publish. */
export function readHostMenu(state: AppState): HostMenu {
  const menu: HostMenu = {}
  for (const [worktreeId, tabs] of Object.entries(state.unifiedTabsByWorktree)) {
    for (const tab of tabs ?? []) {
      if (!isPairedRow(state, worktreeId, tab)) {
        menu[tab.entityId] = localRowFacts(state, tab)
      }
    }
  }
  return menu
}

const SETTLE_MS = 100

function start(bridge: NonNullable<Window['orcaHostMenu']>): void {
  let sent = ''
  let timer: ReturnType<typeof setTimeout> | null = null
  const send = (): void => {
    timer = null
    const menu = readHostMenu(useAppStore.getState())
    const key = JSON.stringify(menu)
    if (key !== sent) {
      sent = key
      bridge.publish(menu)
    }
  }
  const schedule = (): void => {
    timer ??= setTimeout(send, SETTLE_MS)
  }
  useAppStore.subscribe((state, previous) => {
    if (
      state.unifiedTabsByWorktree !== previous.unifiedTabsByWorktree ||
      state.unreadTerminalTabs !== previous.unreadTerminalTabs ||
      state.settings !== previous.settings
    ) {
      schedule()
    }
  })
  subscribeAgentPages(schedule)
  subscribeHandoffLinks(schedule)
  useBundleStore.subscribe(schedule)
  bridge.onBundleEdit(applyBundleEdit)
  schedule()
}

if (typeof window !== 'undefined' && window.orcaHostMenu) {
  start(window.orcaHostMenu)
}
