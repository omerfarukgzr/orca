import type React from 'react'
import { Button } from '@/components/ui/button'
import { SettingsGroup } from '@/components/settings/section-layout/SettingsGroup'
import { SettingsRow } from '@/components/settings/form-controls/SettingsFormControls'
import { useAppStore } from '@/store/index'
import { usePluginPanels } from '@/store/plugins/catalog/plugin-contribution-catalog'

const BUILTIN_NAMES: Record<string, string> = {
  explorer: 'Dosyalar',
  'source-control': 'Kaynak kontrolü',
  checks: 'Kontroller',
  'pr-checks': 'PR kontrolleri',
  ports: 'Portlar',
  vault: 'Ajanlar',
  workspaces: 'Bağlı worktree’ler'
}

export function HiddenRightSidebarTabs(): React.JSX.Element {
  const hidden = useAppStore((s) => s.activityBarHidden)
  const setHidden = useAppStore((s) => s.setActivityBarHidden)
  const panels = usePluginPanels()
  const nameOf = (id: string): string => {
    const panel = panels.find((p) => p.tabKey === id)
    return panel ? `${panel.pluginName}: ${panel.title}` : (BUILTIN_NAMES[id] ?? id)
  }
  return (
    <SettingsGroup title="Gizlenen sağ panel sekmeleri">
      {hidden.length === 0 ? (
        <SettingsRow
          label="Gizlenen sekme yok"
          description="Sağ panelin üstündeki dişliden ya da bir sekmeye sağ tıklayıp Gizle dersen burada görünür."
          control={null}
        />
      ) : (
        hidden.map((id) => (
          <SettingsRow
            key={id}
            label={nameOf(id)}
            description="Sağ panelde gizli."
            control={
              <Button
                variant="outline"
                size="sm"
                onClick={() => setHidden(hidden.filter((other) => other !== id))}
              >
                Göster
              </Button>
            }
          />
        ))
      )}
    </SettingsGroup>
  )
}
