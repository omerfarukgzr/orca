import { openLspTarget, type LspTarget } from './lsp-open-location'

const LIMIT = 100
const back: LspTarget[] = []
const forward: LspTarget[] = []

function same(a: LspTarget | undefined, b: LspTarget): boolean {
  return Boolean(a && a.filePath === b.filePath && a.line === b.line)
}

/** Records where a jump started, so ⌘[ can come back to it. */
export function recordJumpOrigin(origin: LspTarget): void {
  if (!same(back.at(-1), origin)) {
    back.push(origin)
    if (back.length > LIMIT) {
      back.shift()
    }
  }
  forward.length = 0
}

export function navigateBack(current: LspTarget | null): boolean {
  const target = back.pop()
  if (!target) {
    return false
  }
  if (current) {
    forward.push(current)
  }
  return openLspTarget(target, current?.filePath ?? null)
}

export function navigateForward(current: LspTarget | null): boolean {
  const target = forward.pop()
  if (!target) {
    return false
  }
  if (current) {
    back.push(current)
  }
  return openLspTarget(target, current?.filePath ?? null)
}
