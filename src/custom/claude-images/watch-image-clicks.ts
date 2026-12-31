import type { ManagedPane } from '@/lib/pane-manager/pane-manager-types'
import { useAppStore } from '@/store/index'
import { paneClaudeSession } from '../chat-find/chat-find-session'
import { customLog } from '../event-log/custom-log'
import { isCustomFeatureEnabled } from '../features'
import { findPicture } from './find-picture'
import { readThumbnail, thumbnailIdAt } from './thumbnail'

/** A press that moves further than this is a selection, not a click. */
const CLICK_SLOP_PX = 4
/** Claude redraws a thumbnail at another size under the same id, so an answer is not kept for long. */
const KEEP_ANSWER_MS = 60_000

type Press = { event: MouseEvent; imageId: number }

/** Shows the picture of a clicked thumbnail, and passes the click on to Claude when it is not found. */
export function watchImageClicks(
  pane: Pick<ManagedPane, 'terminal' | 'container' | 'leafId'>,
  tabId: string,
  worktreeId: string,
  show: (picture: Blob) => void
): () => void {
  const { terminal, container } = pane
  const answers = new Map<number, { at: number; picture: Promise<Blob | null> }>()
  const passedOn = new WeakSet<Event>()
  let press: Press | null = null
  let looking = false
  let hovered: number | null = null
  let stopped = false

  const find = (imageId: number): Promise<Blob | null> => {
    const kept = answers.get(imageId)
    if (kept && Date.now() - kept.at < KEEP_ANSWER_MS) {
      return kept.picture
    }
    const picture = look(imageId)
      .catch((error: unknown) => {
        customLog('claude-images', 'find-failed', { tabId, error: String(error) })
        return null
      })
      .then((found) => {
        // Claude may draw an image before its transcript holds it, so "not found" is asked again.
        if (!found) {
          answers.delete(imageId)
        }
        return found
      })
    answers.set(imageId, { at: Date.now(), picture })
    return picture
  }

  const look = async (imageId: number): Promise<Blob | null> => {
    const session = paneClaudeSession(pane, tabId, worktreeId)
    const ptyId = container.dataset.ptyId
    const thumbnail = session && ptyId ? await readThumbnail(ptyId, imageId) : null
    return session && thumbnail ? findPicture(session, thumbnail) : null
  }

  const imageUnder = (event: MouseEvent): number | null =>
    isCustomFeatureEnabled('claude-images', useAppStore.getState().settings) &&
    event.target instanceof Node &&
    terminal.element?.contains(event.target)
      ? thumbnailIdAt(terminal, event)
      : null

  const passOn = (event: MouseEvent, type: 'mousedown' | 'mouseup'): void => {
    const { clientX, clientY, screenX, screenY, detail } = event
    const copy = new MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      view: window,
      button: 0,
      buttons: type === 'mousedown' ? 1 : 0,
      clientX,
      clientY,
      screenX,
      screenY,
      detail
    })
    passedOn.add(copy)
    event.target?.dispatchEvent(copy)
  }

  const swallow = (event: MouseEvent): void => {
    event.preventDefault()
    event.stopImmediatePropagation()
  }

  const open = async ({ event, imageId }: Press): Promise<void> => {
    const startedAt = performance.now()
    looking = true
    const picture = await find(imageId)
    looking = false
    if (stopped) {
      return
    }
    customLog('claude-images', picture ? 'opened' : 'passed-on', {
      tabId,
      ms: Math.round(performance.now() - startedAt)
    })
    if (picture) {
      show(picture)
    } else {
      passOn(event, 'mousedown')
      passOn(event, 'mouseup')
    }
  }

  const onMouseMove = (event: MouseEvent): void => {
    if (press) {
      const { event: from } = press
      if (Math.hypot(event.clientX - from.clientX, event.clientY - from.clientY) > CLICK_SLOP_PX) {
        press = null
        passOn(from, 'mousedown')
      }
      return
    }
    const imageId = event.buttons === 0 ? imageUnder(event) : null
    if (imageId !== null && imageId !== hovered) {
      // A pointer rests on the thumbnail before it clicks; the picture is ready by then.
      void find(imageId)
    }
    hovered = imageId
  }

  const onMouseDown = (event: MouseEvent): void => {
    if (passedOn.has(event)) {
      return
    }
    press = null
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) {
      return
    }
    const imageId = imageUnder(event)
    if (imageId === null || !paneClaudeSession(pane, tabId, worktreeId)) {
      return
    }
    swallow(event)
    terminal.focus()
    if (!looking) {
      press = { event, imageId }
    }
  }

  const onMouseUp = (event: MouseEvent): void => {
    if (passedOn.has(event) || !press) {
      return
    }
    const pressed = press
    press = null
    swallow(event)
    void open(pressed)
  }

  const listening = new AbortController()
  const options = { capture: true, signal: listening.signal }
  container.addEventListener('mousemove', onMouseMove, options)
  container.addEventListener('mousedown', onMouseDown, options)
  container.addEventListener('mouseup', onMouseUp, options)
  return () => {
    stopped = true
    listening.abort()
  }
}
