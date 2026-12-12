import React, { useSyncExternalStore } from 'react'
import { ContextMenuItem } from '@/components/ui/context-menu'

let open = false
let hosts = 0
const listeners = new Set<() => void>()
const emit = (): void => listeners.forEach((listener) => listener())
const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function setRightSidebarTabsMenuOpen(next: boolean): void {
  if (open !== next) {
    open = next
    emit()
  }
}

export function useRightSidebarTabsMenuOpen(): boolean {
  return useSyncExternalStore(subscribe, () => open)
}

/** Counts mounted customizers so the context menu only offers the item where one can open. */
export function registerRightSidebarTabsHost(): () => void {
  hosts += 1
  emit()
  return () => {
    hosts -= 1
    emit()
  }
}

/** True while a customizer is mounted: the context menu then leaves show/reset rows to it. */
export function useRightSidebarTabsHosted(): boolean {
  return useSyncExternalStore(subscribe, () => hosts > 0)
}

/** Right-click entry that replaces the old gear button. */
export function RightSidebarTabsMenuItem(): React.JSX.Element | null {
  const hasHost = useRightSidebarTabsHosted()
  if (!hasHost) {
    return null
  }
  return (
    <ContextMenuItem
      data-right-sidebar-tabs-item=""
      // Wait for the context menu to close and hand focus back before opening the customizer.
      onSelect={() => window.setTimeout(() => setRightSidebarTabsMenuOpen(true), 0)}
    >
      Sekmeleri özelleştir…
    </ContextMenuItem>
  )
}
