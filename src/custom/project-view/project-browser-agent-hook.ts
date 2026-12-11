import { ORCA_LAYOUT_OWNER_IS_MAIN } from '../../shared/workspace-layout/layout-owner-switch'
import { acquireBrowserAutomationBootstrapLease } from '@/hooks/ipc-events/browser/browser-automation-bootstrap-lease'
import { joinProjectBrowserForAgent } from './project-browser-join'

/** Wires the agent bridge's own reply and lease into joinProjectBrowserForAgent. */
export function joinAgentTab(
  store: Parameters<typeof joinProjectBrowserForAgent>[0],
  worktreeId: string,
  data: Parameters<typeof joinProjectBrowserForAgent>[2]
): boolean {
  return joinProjectBrowserForAgent(store, worktreeId, data, {
    layoutOwnerIsMain: ORCA_LAYOUT_OWNER_IS_MAIN,
    acquireLease: acquireBrowserAutomationBootstrapLease,
    reply: (args) => window.api.ui.replyTabCreate(args)
  })
}
