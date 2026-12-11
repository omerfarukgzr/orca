import { useAppStore } from '@/store/index'
import { resolveLinkOpenSidePlacement as orcaSidePlacement } from '@/lib/links/placement/adjacent-link-open-group'
import { isProjectViewEnabled } from './project-view-model'

/** A link opens in the project's browser layer: a tab in the clicking group, never a side split. */
export function resolveLinkOpenSidePlacement(
  input: Parameters<typeof orcaSidePlacement>[0]
): ReturnType<typeof orcaSidePlacement> {
  if (input.sourceGroupId && isProjectViewEnabled(useAppStore.getState().settings)) {
    return { groupId: input.sourceGroupId }
  }
  return orcaSidePlacement(input)
}
