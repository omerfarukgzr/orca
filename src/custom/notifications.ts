import { getCustomFeatureNumber, isCustomFeatureEnabled } from './features'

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

export function formatCustomNotification<T extends { title: string; body: string }>(options: T): T {
  if (!isCustomFeatureEnabled('short-notifications')) {
    return options
  }
  return {
    ...options,
    title: clipAtWord(options.title, getCustomFeatureNumber('short-notifications', 'titleMax')),
    body: clipAtWord(options.body, getCustomFeatureNumber('short-notifications', 'bodyMax'))
  }
}
