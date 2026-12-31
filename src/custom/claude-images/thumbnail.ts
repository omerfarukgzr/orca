import type { Terminal } from '@xterm/xterm'
import { getTerminalBufferPositionForMouseEvent } from '@/components/terminal-pane/input/pointer/terminal-mouse-buffer-position'

/** A terminal draws an image through these cells; their colour is the image's id. */
const PLACEHOLDER = '\u{10EEEE}'

export function thumbnailIdAt(terminal: Terminal, event: MouseEvent): number | null {
  const at = getTerminalBufferPositionForMouseEvent(terminal, event)
  const cell = at && terminal.buffer.active.getLine(at.y - 1)?.getCell(at.x - 1)
  return cell && cell.getChars().startsWith(PLACEHOLDER) && !cell.isFgDefault()
    ? cell.getFgColor()
    : null
}

/** The image as Claude last sent it to the terminal. */
export async function readThumbnail(ptyId: string, imageId: number): Promise<Blob | null> {
  const commands = await window.api.pty.getPlaceholderImages(ptyId, [imageId])
  let payload = ''
  for (const command of commands) {
    // oxlint-disable-next-line no-control-regex -- the terminal's own image command
    const [, control = '', part = ''] = /^\x1b_G([^;]*);?([^\x1b]*)/.exec(command) ?? []
    if (control.includes('a=p')) {
      break
    }
    if (control.includes('a=t') && !control.includes('f=100')) {
      return null
    }
    payload += part
  }
  return payload
    ? new Blob([Uint8Array.from(atob(payload), (char) => char.charCodeAt(0))], {
        type: 'image/png'
      })
    : null
}
