import { makeClaudeNotice, type ClaudeNoticeInput } from './claude-notice'
import { getCustomFeatureNumber, isCustomFeatureEnabled } from './features'
import { customLog } from './event-log/custom-log'

function clipAtWord(raw: string, maxLen: number): string {
  const firstLine = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length > 0)
  if (!firstLine) {
    return ''
  }
  const compact = firstLine.replace(/\s+/g, ' ').trim()
  if (compact.length <= maxLen) {
    return compact
  }
  const slice = compact.slice(0, Math.max(1, maxLen - 1))
  const lastSpace = slice.lastIndexOf(' ')
  const cut = lastSpace >= Math.floor(maxLen * 0.5) ? slice.slice(0, lastSpace) : slice
  return `${cut.trimEnd()}…`
}

/** The terminal bell's desktop banner stays off while the personal switch is on, whatever Settings say. */
export function withCustomNotificationSettings<T extends { terminalBell: boolean }>(
  settings: T
): T {
  return isCustomFeatureEnabled('quiet-terminal-bell')
    ? { ...settings, terminalBell: false }
    : settings
}

export function formatCustomNotification<T extends { title: string; body: string }>(
  options: T,
  request?: ClaudeNoticeInput
): T {
  const notice =
    request && isCustomFeatureEnabled('claude-notice') ? makeClaudeNotice(request) : null
  if (notice) {
    customLog('claude-notice', 'notification', {
      title: notice.title,
      hasAnswer: Boolean(request?.agentLastAssistantMessage)
    })
    // Electron shows `subtitle` on macOS; the notice has its own limits, so short-notifications skips it.
    return { ...options, ...notice }
  }
  if (!isCustomFeatureEnabled('short-notifications')) {
    return options
  }
  customLog('short-notifications', 'notification', { title: options.title.slice(0, 60) })
  return {
    ...options,
    title: clipAtWord(options.title, getCustomFeatureNumber('short-notifications', 'titleMax')),
    body: clipAtWord(options.body, getCustomFeatureNumber('short-notifications', 'bodyMax'))
  }
}
