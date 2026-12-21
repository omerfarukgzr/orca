// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LOG_IN_JS, LOG_OUT_STEP_JS, LOGIN_STATE_JS } from './claude-extension-page'

const run = (js: string): unknown => window.eval(js)
const pressed = (selector: string): ReturnType<typeof vi.fn> => {
  const onClick = vi.fn()
  document.querySelector(selector)!.addEventListener('click', onClick)
  return onClick
}

describe("Claude in Chrome's options page", () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  it('has no state while loading', () => {
    expect(run(LOGIN_STATE_JS)).toBe('')
  })

  it('signs out through the account menu (1.0.112), whose item starts with an icon glyph', () => {
    document.body.innerHTML = '<button aria-haspopup="menu" aria-expanded="false">Ali</button>'
    expect(run(LOGIN_STATE_JS)).toBe('in')
    const menu = pressed('button')
    expect(run(LOG_OUT_STEP_JS)).toBe('opened')
    expect(menu).toHaveBeenCalledOnce()
    document.querySelector('button')!.setAttribute('aria-expanded', 'true')
    expect(run(LOG_OUT_STEP_JS)).toBe('wait')
    const item = document.createElement('div')
    item.setAttribute('role', 'menuitem')
    item.innerHTML = '<div>*</div><div>Log out</div>'
    document.body.append(item)
    const out = pressed('[role=menuitem]')
    expect(run(LOG_OUT_STEP_JS)).toBe('pressed')
    expect(out).toHaveBeenCalledOnce()
    expect(menu).toHaveBeenCalledOnce()
  })

  it('still presses a plain Log out button', () => {
    document.body.innerHTML = '<button>Log out</button>'
    const out = pressed('button')
    expect(run(LOGIN_STATE_JS)).toBe('in')
    expect(run(LOG_OUT_STEP_JS)).toBe('pressed')
    expect(out).toHaveBeenCalledOnce()
  })

  it('presses Log in on the signed-out page', () => {
    document.body.innerHTML = '<h1>Log in</h1><button>Log in</button>'
    const login = pressed('button')
    expect(run(LOGIN_STATE_JS)).toBe('out')
    run(LOG_IN_JS)
    expect(login).toHaveBeenCalledOnce()
  })
})
