// Pure Zoom decisions, ported from Cave's CaveModel/Plugins/ZoomRule.swift.

export const FONT_KEY = 'Normal Font'
/** Process names whose terminals follow Zoom alongside Claude sessions. */
export const TARGET_COMMANDS = new Set(['claude', 'agy', 'antigravity'])
export const SIZES = [12, 13, 14, 15, 16, 17, 18, 20, 22, 24]
export const DEFAULT_SIZE = 15

export type ZoomSession = { id: string; tty: string; font: string | null }
export type ZoomChange = { session: string; font: string }

/** − / +: the next step; at either end the size stays; an off-list size moves to the nearest step that way. */
export function stepSize(size: number, delta: number): number {
  const first = SIZES[0]
  const last = SIZES.at(-1) ?? first
  if (delta === 0) {
    return size
  }
  const i = SIZES.indexOf(size)
  if (i !== -1) {
    return SIZES[Math.min(Math.max(i + delta, 0), SIZES.length - 1)]
  }
  return delta > 0
    ? (SIZES.find((s) => s > size) ?? last)
    : (SIZES.findLast((s) => s < size) ?? first)
}

export function validSize(size: unknown): number {
  return typeof size === 'number' && SIZES.includes(size) ? size : DEFAULT_SIZE
}

/** `"\"MesloLGS-NF-Regular 13\""` → the same font at `size`; text without a size stays as it is. */
export function fontAt(json: string, size: number): string {
  const space = json.lastIndexOf(' ')
  if (space === -1 || !json.endsWith('"')) {
    return json
  }
  return `${json.slice(0, space)} ${size}"`
}

/** A tab opened from a zoomed tab starts zoomed; another session's real old font is kept instead. */
function realFont(
  current: string,
  size: number,
  previousSize: number | null,
  old: Record<string, string>
): string {
  const zoomed = [size, previousSize]
    .filter((s): s is number => s !== null)
    .map((s) => fontAt(current, s))
  if (!zoomed.includes(current)) {
    return current
  }
  return (
    Object.values(old)
      .sort()
      .find((f) => !zoomed.includes(f)) ?? current
  )
}

/** One pass: old fonts of sessions that are gone are dropped; a session's old font is recorded once. */
export function planZoom(
  size: number,
  previousSize: number | null,
  old: Record<string, string>,
  live: Set<string>,
  targets: ZoomSession[]
): { changes: ZoomChange[]; old: Record<string, string> } {
  const kept: Record<string, string> = {}
  for (const [id, font] of Object.entries(old)) {
    if (live.has(id)) {
      kept[id] = font
    }
  }
  const changes: ZoomChange[] = []
  for (const s of targets) {
    if (s.font === null) {
      continue
    }
    if (kept[s.id] === undefined) {
      kept[s.id] = realFont(s.font, size, previousSize, kept)
    }
    const target = fontAt(s.font, size)
    if (target !== s.font) {
      changes.push({ session: s.id, font: target })
    }
  }
  return { changes, old: kept }
}
