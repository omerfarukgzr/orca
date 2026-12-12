import { useCallback, useMemo } from 'react'
import { useAgentPresentation } from '@/components/sidebar/workspace-card/activity/useWorktreeAgentRows'

/** Roots and their descendants: an orchestration worker is its coordinator's child, so a roots-only
 * lookup drew it as a bare terminal. Membership only changes in arrange(), which notifies roots\0.
 * Joined to a string so useSyncExternalStore gets a stable snapshot. */
export function useWorktreeAgentKeys(worktreeId: string): string[] {
  const text = useAgentPresentation(
    `roots\0${worktreeId}`,
    useCallback(
      (p) => {
        const out: string[] = []
        const seen = new Set<string>()
        const walk = (keys: readonly string[]): void => {
          for (const key of keys) {
            if (seen.has(key)) {
              continue
            }
            seen.add(key)
            out.push(key)
            walk(p.display.children(key).keys)
          }
        }
        walk(p.display.roots(worktreeId))
        return out.join('\n')
      },
      [worktreeId]
    )
  )
  return useMemo(() => (text ? text.split('\n') : []), [text])
}
