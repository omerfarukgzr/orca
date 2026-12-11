export const PANEL_WIDTH = 320

const ICONS = {
  voice:
    '<path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z"/><path d="M16 9a5 5 0 0 1 0 6"/><path d="M19.364 18.364a9 9 0 0 0 0-12.728"/>',
  zoom: '<path d="M4 7V4h16v3"/><path d="M9 20h6"/><path d="M12 4v16"/>',
  settings:
    '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
  power: '<path d="M12 2v10"/><path d="M18.4 6.6a9 9 0 1 1-12.77.04"/>'
}

// Values mirror the .dark tokens in src/renderer/src/assets/main.css (popover, muted, border, primary).
const CSS = `
:root { color-scheme: dark; --popover:#171717; --fg:#f0f0f0; --muted:#262626; --muted-fg:#acacac;
  --border:rgb(255 255 255 / 0.09); --line:rgb(255 255 255 / 0.07); --primary:#e5e5e5; --primary-fg:#171717;
  --accent:#404040; --unread:#f59e0b; --warn:#f59e0b; }
* { box-sizing:border-box; margin:0; padding:0; }
html, body { background:transparent; overflow:hidden; user-select:none; -webkit-user-select:none; cursor:default; }
body { font:13px/1.35 -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif; color:var(--fg); }
#root { width:${PANEL_WIDTH}px; padding:6px; background:var(--popover); border:1px solid var(--border); border-radius:12px; }
.header { display:flex; align-items:center; gap:10px; padding:8px 10px 4px; }
.mark { width:22px; height:22px; border-radius:7px; background:var(--muted); display:grid; place-items:center; font-weight:700; font-size:12px; }
.title { font-size:13.5px; font-weight:600; }
.sub { font-size:11.5px; color:var(--muted-fg); }
.head { display:flex; align-items:center; gap:6px; padding:14px 10px 6px; font-size:11px; font-weight:600; letter-spacing:.04em; text-transform:uppercase; color:var(--muted-fg); }
.head .count { color:var(--unread); }
.group { margin:0 4px; background:rgb(255 255 255 / 0.03); border:1px solid var(--line); border-radius:10px; overflow:hidden; }
.group.scroll { max-height:${5 * 44 + 22}px; overflow-y:auto; }
.line { display:flex; align-items:center; gap:9px; min-height:36px; padding:0 10px; }
.group .line + .line { border-top:1px solid var(--line); }
button.line { width:100%; border:0; background:transparent; color:inherit; font:inherit; text-align:left; }
button.line:hover { background:var(--muted); }
.icon { width:16px; height:16px; flex:none; color:var(--muted-fg); fill:none; stroke:currentColor; stroke-width:2; stroke-linecap:round; stroke-linejoin:round; }
.grow { flex:1; min-width:0; }
.notice { min-height:44px; }
.notice .name { font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.notice .repo { font-size:12px; color:var(--muted-fg); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.dot { width:8px; height:8px; border-radius:50%; background:var(--unread); flex:none; }
.switch { width:30px; height:18px; border-radius:9px; background:var(--accent); position:relative; flex:none; border:0; transition:background .12s; }
.switch::after { content:""; position:absolute; top:2px; left:2px; width:14px; height:14px; border-radius:50%; background:var(--fg); transition:transform .12s; }
.switch[aria-checked="true"] { background:var(--primary); }
.switch[aria-checked="true"]::after { transform:translateX(12px); background:var(--primary-fg); }
.stepper { display:flex; align-items:center; gap:2px; }
.stepper button { width:24px; height:22px; border:0; border-radius:6px; background:var(--muted); color:var(--fg); font:inherit; font-size:14px; }
.stepper button:hover:not(:disabled) { background:var(--accent); }
.stepper button:disabled { opacity:.4; }
.stepper .val { min-width:26px; text-align:center; font-variant-numeric:tabular-nums; }
.busy { opacity:.6; }
.problem { padding:8px 12px; font-size:12px; color:var(--warn); }
.divider { height:1px; background:var(--line); margin:10px 9px 5px; }
.foot button.line { border-radius:8px; height:30px; min-height:30px; }
.hint { font-size:12px; color:var(--muted-fg); opacity:.7; }
`

const SCRIPT = `
const ICONS = ${JSON.stringify(ICONS)}
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const icon = (n) => '<svg class="icon" viewBox="0 0 24 24">' + ICONS[n] + '</svg>'
const act = (name, arg) => { window.open('orca-menubar://' + name + (arg === undefined ? '' : '/' + encodeURIComponent(arg))) }
window.render = (s) => {
  const parts = []
  parts.push('<div class="header"><div class="mark">O</div><div class="grow"><div class="title">Orca</div>'
    + '<div class="sub">' + esc(s.subtitle) + '</div></div></div>')
  if (s.unread.length > 0) {
    parts.push('<div class="head">Okunmamış <span class="count">' + s.unread.length + '</span></div>')
    parts.push('<div class="group' + (s.unread.length > 5 ? ' scroll' : '') + '">' + s.unread.map((u) =>
      '<button class="line notice" data-act="open-worktree" data-arg="' + esc(u.id) + '"><span class="dot"></span>'
      + '<span class="grow"><div class="name">' + esc(u.name) + '</div><div class="repo">' + esc(u.repo) + '</div></span></button>'
    ).join('') + '</div>')
  }
  parts.push('<div class="head">Sesli mod</div>')
  parts.push('<div class="group"><div class="line">' + icon('voice') + '<span class="grow">Sesli mod</span>'
    + '<button class="switch" role="switch" aria-checked="' + s.voiceOn + '" data-act="voice" data-arg="' + (!s.voiceOn) + '"></button></div></div>')
  if (s.zoom) {
    const z = s.zoom
    parts.push('<div class="head">Zoom</div>')
    parts.push('<div class="group"><div class="line' + (z.busy ? ' busy' : '') + '">' + icon('zoom') + '<span class="grow">Zoom</span>'
      + '<span class="stepper"><button data-act="zoom" data-arg="-1"' + (z.canDown ? '' : ' disabled') + '>−</button>'
      + '<span class="val">' + z.size + '</span><button data-act="zoom" data-arg="1"' + (z.canUp ? '' : ' disabled') + '>+</button></span></div>'
      + (z.problem ? '<div class="problem">' + esc(z.problem) + '</div>' : '') + '</div>')
  }
  parts.push('<div class="divider"></div><div class="foot">'
    + '<button class="line" data-act="settings">' + icon('settings') + '<span class="grow">Ayarlar…</span><span class="hint">⌘,</span></button>'
    + '<button class="line" data-act="quit">' + icon('power') + '<span class="grow">Çık</span><span class="hint">⌘Q</span></button></div>')
  const root = document.getElementById('root')
  root.innerHTML = parts.join('')
  return Math.ceil(root.getBoundingClientRect().height)
}
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]')
  if (el && !el.disabled) act(el.dataset.act, el.dataset.arg)
})
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') act('close') })
`

export function panelHtml(): string {
  return `<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><style>${CSS}</style></head><body><div id="root"></div><script>${SCRIPT}</script></body></html>`
}

export type PanelAction =
  | { kind: 'voice'; on: boolean }
  | { kind: 'zoom'; delta: 1 | -1 }
  | { kind: 'open-worktree'; worktreeId: string }
  | { kind: 'settings' }
  | { kind: 'quit' }
  | { kind: 'close' }

/** Only the panel's own fixed verbs pass; anything else the page could open is dropped. */
export function parsePanelAction(url: string): PanelAction | null {
  const match = /^orca-menubar:\/\/([a-z-]+)(?:\/([^/]*))?$/.exec(url)
  if (!match) {
    return null
  }
  const [, verb, rawArg] = match
  let arg: string | undefined
  try {
    arg = rawArg === undefined ? undefined : decodeURIComponent(rawArg)
  } catch {
    return null
  }
  switch (verb) {
    case 'voice':
      return arg === 'true' || arg === 'false' ? { kind: 'voice', on: arg === 'true' } : null
    case 'zoom':
      return arg === '1' || arg === '-1' ? { kind: 'zoom', delta: arg === '1' ? 1 : -1 } : null
    case 'open-worktree':
      return arg ? { kind: 'open-worktree', worktreeId: arg } : null
    case 'settings':
    case 'quit':
    case 'close':
      return arg === undefined ? { kind: verb } : null
    default:
      return null
  }
}
