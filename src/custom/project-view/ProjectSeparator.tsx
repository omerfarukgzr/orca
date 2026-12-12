import React from 'react'
import { useAppStore } from '@/store/index'
import { isProjectViewEnabled } from './project-view-model'

/** Cave's line between projects (MenuView.listContent), dots at both ends. Shown only in a header row
 *  that carries Orca's inter-group spacer (`pt-1`: every header but the first, unless pinned at top). */
export function ProjectSeparator(): React.JSX.Element | null {
  const enabled = useAppStore((s) => isProjectViewEnabled(s.settings))
  return enabled ? (
    <div aria-hidden className="hidden items-center px-2 pb-0.5 [.pt-1>&]:flex">
      <span className="size-[3px] shrink-0 rounded-full bg-foreground/[0.16]" />
      <span className="h-px flex-1 bg-foreground/[0.08]" />
      <span className="size-[3px] shrink-0 rounded-full bg-foreground/[0.16]" />
    </div>
  ) : null
}
