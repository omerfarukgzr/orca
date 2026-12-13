import { execFile } from 'node:child_process'
import { classifyScriptError, type ScriptError } from './chrome-switch-plan'

// Real Google Chrome driven the way Cave did it (AppBridge/Chromium+PageScript.swift): tabs found by
// URL prefix, buttons pressed with `execute javascript`. Needs macOS Automation permission for Orca
// over Chrome and Chrome's "Allow JavaScript from Apple Events". Every script first asks whether
// Chrome is running, so a closed Chrome is never launched.

const CHROME = 'com.google.Chrome'

export type Scripted<T> = { ok: true; value: T } | { ok: false; error: ScriptError }

const quote = (s: string): string => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
const tabRef = (id: number): string =>
  `tab id ${id} of (first window whose (id of tabs) contains ${id})`

const NOT_RUNNING = '__orca_chrome_not_running__'

/** Runs `body` inside `tell application id "com.google.Chrome"`, only while Chrome is running. */
export function chromeScript(body: string): string {
  return `if application id ${quote(CHROME)} is running then
  tell application id ${quote(CHROME)}
${body}
  end tell
else
  return ${quote(NOT_RUNNING)}
end if`
}

function run(body: string, timeoutMs = 10_000): Promise<Scripted<string>> {
  return new Promise((resolve) => {
    execFile(
      'osascript',
      ['-e', chromeScript(body)],
      { timeout: timeoutMs },
      (error, stdout, stderr) => {
        const out = String(stdout).replace(/\n$/, '')
        if (error) {
          resolve({ ok: false, error: classifyScriptError(String(stderr || error.message)) })
        } else if (out === NOT_RUNNING) {
          resolve({ ok: false, error: 'not_running' })
        } else {
          resolve({ ok: true, value: out })
        }
      }
    )
  })
}

/** Ids of every Chrome tab whose URL starts with the prefix, in window and tab order. */
export async function chromeTabIds(urlPrefix: string): Promise<Scripted<number[]>> {
  const r = await run(`set out to ""
repeat with w in windows
  repeat with t in tabs of w
    if URL of t starts with ${quote(urlPrefix)} then set out to out & (id of t) & ","
  end repeat
end repeat
return out`)
  if (!r.ok) {
    return r
  }
  const ids = r.value
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n > 0)
  return { ok: true, value: ids }
}

/** The script's string result in that tab. */
export function chromeRunJs(tabId: number, js: string): Promise<Scripted<string>> {
  return run(`return execute ${tabRef(tabId)} javascript ${quote(js)}`)
}

export async function chromeCloseTab(tabId: number): Promise<void> {
  await run(`close ${tabRef(tabId)}`)
}

const BUTTONS_JS =
  'JSON.stringify([...document.querySelectorAll("button,a")].map(b=>b.innerText.trim()).filter(Boolean))'

/** The labels of the page's buttons and links; an error when Chrome refused the script. */
export async function chromeButtons(tabId: number): Promise<Scripted<string[]>> {
  const r = await chromeRunJs(tabId, BUTTONS_JS)
  if (!r.ok) {
    return r
  }
  try {
    const parsed: unknown = JSON.parse(r.value)
    return { ok: true, value: Array.isArray(parsed) ? parsed.map(String) : [] }
  } catch {
    return { ok: true, value: [] }
  }
}

export async function chromeClick(tabId: number, label: string): Promise<void> {
  await chromeRunJs(
    tabId,
    `[...document.querySelectorAll("button,a")].find(b=>b.innerText.trim()===${JSON.stringify(label)})?.click(); "ok"`
  )
}
