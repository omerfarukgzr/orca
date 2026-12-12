import { Keyboard, RotateCcw } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu'

/** Orca's ⋮ actions (reset order, all shortcuts) as plain rows under the customizer list. */
export function CustomizerFooterItems({
  onReset,
  onOpenShortcutSettings
}: {
  onReset: () => void
  onOpenShortcutSettings: () => void
}): React.JSX.Element {
  const t = useTranslate()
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
