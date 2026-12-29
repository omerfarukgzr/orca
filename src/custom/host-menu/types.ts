// What a host's sidebar knows about one of its rows beyond Orca's own tab record. The host's window computes
// it, its main process puts it on the rows paired Orcas read, and their sidebars draw from it.
// Safe for main, preload and renderer.
import type { AgentType } from '../../shared/agent-status/contracts/agent-status-types'
import type { BundleEdit } from '../tab-bundle/bundle-edit'

/** Here, not in the store that keeps them: main reads this type. */
export type Bundle = { id: string; name: string; color: string }

export type HostMenuFacts = {
  /** The terminal tab this handoff or page was opened from (that host's own id). */
  openerTabId?: string
  /** The agent that opened this page. */
  agent?: AgentType
  /** The row has waited for the user since then; a later look on the viewing machine settles it there. */
  waitingSince?: number
  /** Never opened on its host. */
  unopened?: true
  /** The tab group it stands in (tab-bundle). */
  bundle?: Bundle
}

/** By the host's tab entity id. Every tab the window holds is listed, an empty entry for a plain one. */
export type HostMenu = Record<string, HostMenuFacts>

export const HOST_MENU_CHANNEL = 'custom:host-menu'
/** Main asks a window to change its tab groups for a paired Mac, and the window answers. */
export const BUNDLE_EDIT_CHANNEL = 'custom:tab-bundle-edit'
export const BUNDLE_EDIT_DONE_CHANNEL = 'custom:tab-bundle-edit-done'

export type HostMenuBridge = {
  publish: (menu: HostMenu) => void
  onBundleEdit: (apply: (edit: BundleEdit) => boolean) => void
}

declare global {
  // oxlint-disable-next-line typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface Window {
    orcaHostMenu?: HostMenuBridge
  }
}
