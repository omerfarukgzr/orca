import React from 'react'
import OrcaWorktreeList from '@/components/sidebar/worktree-list/listing/WorktreeList'
import { ProjectViewGate } from './ProjectViewGate'

/** Stands in for Orca's WorktreeList: the project list while the setting is on, Orca's list otherwise. */
function ProjectViewWorktreeList(
  props: React.ComponentProps<typeof OrcaWorktreeList>
): React.JSX.Element {
  return (
    <ProjectViewGate>
      <OrcaWorktreeList {...props} />
    </ProjectViewGate>
  )
}

export default ProjectViewWorktreeList
