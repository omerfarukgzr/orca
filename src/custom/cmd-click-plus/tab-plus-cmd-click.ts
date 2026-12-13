import type React from 'react'
import { useAppStore } from '@/store/index'
import { ensureClientCreationActionAllowed } from '@/lib/workspace/creation/surface-policy/client-creation-action-error'
import { launchAgentInNewTabWithOutcome } from '@/lib/agent-session/launch/new-tab/launch-agent-in-new-tab'
import { captureNativeChatComposerFocusIntent } from '@/components/native-chat/composer/focus/native-chat-composer-focus-intent'
import { createNonSecureContextUuid } from '../../shared/identifiers/non-secure-context-uuid'
import { isCustomFeatureEnabled } from '../features'
import { customLog } from '../event-log/custom-log'

/** Yeni Claude sekmesini verilen panelde (yoksa çalışma alanının etkin panelinde) açar. */
export function launchClaudeTab(worktreeId: string, groupId?: string): void {
  const state = useAppStore.getState()
  launchAgentInNewTabWithOutcome({
    requestId: createNonSecureContextUuid(),
    focusIntent: captureNativeChatComposerFocusIntent(),
    agent: 'claude',
    worktreeId,
    groupId:
      groupId ??
      state.activeGroupIdByWorktree[worktreeId] ??
      state.groupsByWorktree[worktreeId]?.[0]?.id,
    launchSource: 'shortcut'
  })
}

/**
 * Sekme çubuğundaki "+" için ⌘+tık: menü açılmaz; tarayıcı öndeyse yeni tarayıcı,
 * değilse yeni Claude sekmesi açılır. Radix menüsü pointerdown'da açıldığı için
 * orada preventDefault edilir. İşlendiyse true döner.
 */
export function handleTabPlusCmdPointerDown(
  event: React.PointerEvent,
  {
    worktreeId,
    groupId,
    openBrowser
  }: { worktreeId: string; groupId?: string; openBrowser: () => void }
): boolean {
  if (!event.metaKey || event.button !== 0) {
    return false
  }
  const state = useAppStore.getState()
  if (!isCustomFeatureEnabled('cmd-click-plus', state.settings)) {
    return false
  }
  event.preventDefault()
  event.stopPropagation()
  customLog('cmd-click-plus', 'tab plus', {
    worktreeId,
    groupId,
    opens: state.activeTabType === 'browser' ? 'browser' : 'claude'
  })
  if (state.activeTabType === 'browser') {
    if (ensureClientCreationActionAllowed(worktreeId, 'managed-browser')) {
      openBrowser()
    }
    return true
  }
  launchClaudeTab(worktreeId, groupId)
  return true
}
