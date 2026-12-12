import { useAppStore } from '@/store/index'
import { ensureClientCreationActionAllowed } from '@/lib/workspace/creation/surface-policy/client-creation-action-error'
import { isCustomFeatureEnabled } from '../features'

/** ⌘T (tab.newTerminal) while a browser tab is in front opens a browser tab, as ⇧⌘B would; true when handled. */
export function openBrowserForNewTab(worktreeId: string, openBrowser: () => void): boolean {
  const state = useAppStore.getState()
  if (
    !isCustomFeatureEnabled('cmd-t-by-focus', state.settings) ||
    state.activeTabType !== 'browser'
  ) {
    return false
  }
  if (ensureClientCreationActionAllowed(worktreeId, 'managed-browser')) {
    openBrowser()
  }
  return true
}
