import { Keyboard, RotateCcw } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store/index'
import { isCustomFeatureEnabled } from '../features'
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu'

/** Orca's ⋮ actions (reset order, all shortcuts) as plain rows under the customizer list. */
export function CustomizerFooterItems({
  onReset,
  onOpenShortcutSettings
}: {
  onReset: () => void
  onOpenShortcutSettings: () => void
}): React.JSX.Element | null {
  const t = useTranslate()
  const enabled = useAppStore((s) => isCustomFeatureEnabled('tab-create-menu', s.settings))
  if (!enabled) {
    return null
  }
  return (
    <>
      <DropdownMenuSeparator />
      <DropdownMenuItem
        onSelect={(event) => {
          event.preventDefault()
          onReset()
        }}
      >
        <RotateCcw />
        {t('tabBar.createRow.reset', 'Reset Order')}
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={onOpenShortcutSettings}>
        <Keyboard />
        {t('tabBar.createRow.allShortcuts', 'All Keyboard Shortcuts…')}
      </DropdownMenuItem>
    </>
  )
}
