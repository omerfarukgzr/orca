// The same bounds Orca's ⌘+ / ⌘− terminal zoom uses (useTerminalFontZoom.ts).
export const MIN_ZOOM_FONT = 8
export const MAX_ZOOM_FONT = 32

export function stepTerminalFont(size: number | undefined, delta: 1 | -1): number {
  return Math.min(MAX_ZOOM_FONT, Math.max(MIN_ZOOM_FONT, (size ?? 14) + delta))
}
