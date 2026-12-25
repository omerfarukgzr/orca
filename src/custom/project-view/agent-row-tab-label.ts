import { useAppStore } from '@/store/index'
import { useLiveTabLabel } from '@/store/keyed-subscriptions/use-keyed-store-hooks'
import { useWorktreeAgentRow } from '@/components/sidebar/workspace-card/activity/useWorktreeAgentRows'
import type { DashboardAgentRow } from '@/lib/agent-status/presentation/dashboard-agent-row'
import { getAgentRowPrimaryText } from '../../shared/agent-status/presentation/agent-row-primary-text'
import { resolveUnifiedTabLabel } from '../../shared/workspace-layout/tab-groups/tab-title-resolution'
import type { Tab } from '../../shared/workspace-layout/tab-groups/tab-types'

/** The pane's agent row. Before the first message it has no prompt and Orca's row would print its
 *  state ("Tamamlandı"); the tab's name ("Claude Code") stands in until the prompt replaces it. */
export function useAgentRowWithTabLabel(paneKey: string, tab: Tab): DashboardAgentRow | undefined {
  const row = useWorktreeAgentRow(paneKey)
  const generatedTitles = useAppStore((s) => s.settings?.tabAutoGenerateTitle === true)
  const tabLabel = useLiveTabLabel(tab.id, resolveUnifiedTabLabel(tab, generatedTitles, 'Terminal'))
  if (!row || getAgentRowPrimaryText(row.entry) || !tabLabel.trim()) {
    return row
  }
  return { ...row, entry: { ...row.entry, prompt: tabLabel } }
}
