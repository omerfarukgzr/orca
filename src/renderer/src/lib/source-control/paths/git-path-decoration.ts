import type { GitFileStatus } from '../../../../../shared/git/status/git-status-types'
import { JETBRAINS_STATUS_COLORS } from '../../../../../custom/jetbrains-file-colors/jetbrains-file-colors' // CUSTOM-HOOK: jetbrains-file-colors

export const STATUS_COLORS: Record<GitFileStatus, string> = {
  modified: 'var(--git-decoration-modified)',
  added: 'var(--git-decoration-added)',
  deleted: 'var(--git-decoration-deleted)',
  renamed: 'var(--git-decoration-renamed)',
  untracked: 'var(--git-decoration-untracked)',
  copied: 'var(--git-decoration-copied)'
}
Object.assign(STATUS_COLORS, JETBRAINS_STATUS_COLORS) // CUSTOM-HOOK: jetbrains-file-colors
