import { useAppStore } from '@/store/index'
import { ensureClientCreationActionAllowed } from '@/lib/workspace/creation/surface-policy/client-creation-action-error'
import { isCustomFeatureEnabled } from '../features'
import { customLog } from '../event-log/custom-log'

/** ⌘T (tab.newTerminal) while a browser tab is in front opens a browser tab, as ⇧⌘B would; true when handled. */
export function openBrowserForNewTab(worktreeId: string, openBrowser: () => void): boolean {
  const state = useAppStore.getState()
  if (
    !isCustomFeatureEnabled('cmd-t-by-focus', state.settings) ||
    state.activeTabType !== 'browser'
  ) {
    return false
  }
  customLog('cmd-t-by-focus', 'new browser tab instead of terminal', { worktreeId })
  if (ensureClientCreationActionAllowed(worktreeId, 'managed-browser')) {
    openBrowser()
  }
  return true
}
