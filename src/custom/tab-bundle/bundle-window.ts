// Apart from the RPC method: Orca's startup sets the window, and must not load the RPC code for it.
import type { BundleEdit } from './bundle-edit'

type AskWindow = (windowId: number, edit: BundleEdit) => Promise<boolean>
let askWindow: AskWindow | null = null

export function setBundleWindow(ask: AskWindow): void {
  askWindow = ask
}

export async function askBundleWindow(windowId: number, edit: BundleEdit): Promise<boolean> {
  return (await askWindow?.(windowId, edit)) ?? false
}
