import type { IBufferCell, Terminal } from '@xterm/xterm'
import { isEmptyClaudePrompt, type PromptCell } from './claude-prompt-screen'

const FOCUS_SETTLE_MS = 300
const BRIGHT_BLACK = 8

/** Claude writes its hint dim, or in grey when it knows the background. */
function isMuted(cell: IBufferCell): boolean {
  const color = cell.getFgColor()
  const isGrey = (color & 0xff) === ((color >> 8) & 0xff) && (color & 0xff) === color >> 16
  return (
    cell.isDim() !== 0 ||
    (cell.isFgRGB() && isGrey) ||
    (cell.isFgPalette() && color === BRIGHT_BLACK)
  )
}

export function isAtEmptyClaudePrompt(terminal: Terminal): boolean {
  const buffer = terminal.buffer.active
  const row = buffer.baseY + buffer.cursorY
  const line = buffer.getLine(row)
  if (!line || buffer.viewportY !== buffer.baseY) {
    return false
  }
  const cells: PromptCell[] = []
  for (let column = 0; column < line.length; column += 1) {
    const cell = line.getCell(column)
    cells.push({ chars: cell?.getChars() ?? '', muted: cell ? isMuted(cell) : false })
  }
  return isEmptyClaudePrompt({
    above: buffer.getLine(row - 1)?.translateToString(true) ?? '',
    below: buffer.getLine(row + 1)?.translateToString(true) ?? '',
    cells,
    cursorColumn: buffer.cursorX
  })
}

/** Leaving the terminal inside Orca drops the recording; another app in front does not. */
export function watchFocusLeft(terminal: Terminal, onLeft: () => void): () => void {
  const element = terminal.element
  const check = (): void => {
    if (
      !element?.isConnected ||
      element.offsetParent === null ||
      (document.hasFocus() && !element.contains(document.activeElement))
    ) {
      onLeft()
    }
  }
  const timer = setInterval(check, FOCUS_SETTLE_MS)
  return () => clearInterval(timer)
}
