import { customLog } from '../../event-log/custom-log'
import type { CustomLspLocation } from '../lsp-types'

/** One event-log line per ⌘-click: what the click was going to do, so "the click went nowhere" can be traced. */
export function logDefinitionClick(
  locations: readonly CustomLspLocation[],
  onDeclaration: boolean,
  firstIsSameFile: boolean
): void {
  const first = locations[0]
  if (!first) {
    return
  }
  customLog('lsp', 'click', {
    result: onDeclaration
      ? 'usages'
      : locations.length > 1
        ? 'choose'
        : firstIsSameFile
          ? 'same-file'
          : 'other-file',
    target: first.filePath.split('/').slice(-2).join('/'),
    line: first.startLine + 1
  })
}
