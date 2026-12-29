import { Copy } from 'lucide-react'
import { ContextMenuItem } from '@/components/ui/context-menu'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import { formatTabReference, type TabReference } from './tab-reference'
import { copyClipboardText } from '@/lib/clipboard/copy-clipboard-text'
import { BundleTabMenuItems } from '../../../../../custom/tab-bundle/BundleTabMenuItems' // CUSTOM-HOOK: tab-bundle

export function CopyTabIdMenuItem({
  reference,
  menuKind = 'dropdown',
  label
}: {
  reference: TabReference
  menuKind?: 'dropdown' | 'context'
  label?: string
}): React.JSX.Element {
  const t = useTranslate()
  const Item = menuKind === 'context' ? ContextMenuItem : DropdownMenuItem
  const copyTabId = async (): Promise<void> => {
    await copyClipboardText({
      text: formatTabReference(reference),
      successMessage: t('components.tab.bar.CopyTabIdMenuItem.copied', 'Tab ID copied'),
      failureMessage: t('components.tab.bar.CopyTabIdMenuItem.failed', 'Could not copy tab ID')
    })
  }

  return (
    <>
      {/* CUSTOM-HOOK: tab-bundle, every tab kind's context menu draws this row */}
      {menuKind === 'context' ? <BundleTabMenuItems tabId={reference.unifiedTabId} /> : null}
      <Item onSelect={() => void copyTabId()}>
        <Copy className="size-3.5" />
        {label ?? t('components.tab.bar.CopyTabIdMenuItem.copy', 'Copy Tab ID')}
      </Item>
    </>
  )
}
