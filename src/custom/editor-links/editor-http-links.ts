// Monaco opens http(s) links via window.open (system browser); route them like a terminal link click.
import type * as Monaco from 'monaco-editor'
import { useAppStore } from '@/store/index'
import {
  httpLinkDirectClickDestination,
  openRoutedHttpLink
} from '@/lib/browser/navigation/http-link-destinations'
import { getNavigationModelContext } from '@/lib/editor/navigation/monaco-navigation-context'
import { resolveNativeChatHttpLinkRouting } from '@/components/native-chat/links/actions/native-chat-link-target-actions'
import { isCustomFeatureEnabled } from '../features'
import { customLog } from '../event-log/custom-log'

function clickedEditorWorktreeId(monaco: typeof Monaco): string | null {
  const editor = monaco.editor.getEditors().find((e) => e.hasTextFocus() || e.hasWidgetFocus())
  const uri = editor?.getModel()?.uri.toString()
  return (uri ? getNavigationModelContext(uri)?.worktreeId : null) ?? null
}

export function openEditorHttpLink(monaco: typeof Monaco, resource: Monaco.Uri): boolean {
  const state = useAppStore.getState()
  if (!isCustomFeatureEnabled('editor-links', state.settings)) {
    return false
  }
  if (resource.scheme !== 'http' && resource.scheme !== 'https') {
    return false
  }
  const worktreeId = clickedEditorWorktreeId(monaco) ?? state.activeWorktreeId ?? null
  if (!worktreeId) {
    return false
  }
  const url = resource.toString(true)
  const { sourceOwner, destinations } = resolveNativeChatHttpLinkRouting(state, worktreeId, url)
  if (sourceOwner.kind === 'unknown') {
    return false
  }
  customLog('editor-links', 'open link', { worktreeId, host: resource.authority })
  // Monaco's link gesture is already the direct (Cmd) click, as in the terminal.
  openRoutedHttpLink(url, {
    worktreeId,
    sourceOwner,
    modifierHeld: false,
    forceDestination: httpLinkDirectClickDestination(destinations, false)
  })
  return true
}

export function installEditorHttpLinks(monaco: typeof Monaco): void {
  monaco.editor.registerLinkOpener({ open: (resource) => openEditorHttpLink(monaco, resource) })
}
