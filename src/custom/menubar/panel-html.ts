export const PANEL_WIDTH = 340

const ICONS = {
  voice:
    '<path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z"/><path d="M16 9a5 5 0 0 1 0 6"/><path d="M19.364 18.364a9 9 0 0 0 0-12.728"/>',
  zoom: '<path d="M4 7V4h16v3"/><path d="M9 20h6"/><path d="M12 4v16"/>',
  settings:
    '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
  power: '<path d="M12 2v10"/><path d="M18.4 6.6a9 9 0 1 1-12.77.04"/>',
  terminal:
    '<path d="m7 11 2-2-2-2"/><path d="M11 13h4"/><rect width="18" height="18" x="3" y="3" rx="2" ry="2"/>',
  done: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
  waiting:
    '<path d="M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>'
}

// Values mirror the .dark tokens in src/renderer/src/assets/main.css (popover, muted, border, primary, destructive,
// agent-working-text, agent-question; emerald-500 is AgentStateDot's done check).
const CSS = `
:root { color-scheme: dark; --popover:#171717; --fg:#f0f0f0; --muted:#262626; --muted-fg:#acacac;
  --border:rgb(255 255 255 / 0.09); --line:rgb(255 255 255 / 0.07); --primary:#e5e5e5; --primary-fg:#171717;
  --accent:#404040; --warn:#f59e0b; --danger:#ff6568; --working:#facc15; --question:#f97316; --done:#10b981; }
* { box-sizing:border-box; margin:0; padding:0; }
html, body { background:transparent; overflow:hidden; user-select:none; -webkit-user-select:none; cursor:default; }
body { font:13px/1.35 -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif; color:var(--fg); }
#root { width:${PANEL_WIDTH}px; padding:6px; background:var(--popover); border:1px solid var(--border); border-radius:16px; }
.header { display:flex; align-items:center; gap:10px; padding:8px 11px 4px; }
.logo { width:22px; height:22px; flex:none; border-radius:7px; background:var(--muted); display:grid; place-items:center; font-weight:700; font-size:12px; }
.title { font-size:13.5px; font-weight:600; }
.sub { font-size:11.5px; color:var(--muted-fg); }
.head { display:flex; align-items:center; gap:6px; padding:14px 11px 6px; font-size:11px; font-weight:600; letter-spacing:.04em; text-transform:uppercase; color:var(--muted-fg); }
.head .count { color:var(--danger); }
.states { display:flex; align-items:center; gap:10px; }
.state { display:flex; align-items:center; gap:4px; font-size:11.5px; font-weight:500; color:var(--muted-fg); font-variant-numeric:tabular-nums; }
.glyph { width:10px; height:10px; flex:none; fill:none; stroke:currentColor; stroke-width:2.4; stroke-linecap:round; stroke-linejoin:round; }
.glyph.done { color:var(--done); } .glyph.waiting { color:var(--question); }
.spin { width:10px; height:10px; flex:none; border-radius:50%; border:1.5px solid rgb(250 204 21 / 0.25); border-top-color:var(--working); animation:spin 1s linear infinite; }
@keyframes spin { to { transform:rotate(360deg); } }
.group { margin:0; background:rgb(255 255 255 / 0.03); border:1px solid var(--line); border-radius:10px; overflow:hidden; }
.group.scroll { max-height:${5 * 51 - 1 + 25}px; overflow-y:auto; }
.line { display:flex; align-items:center; gap:9px; min-height:36px; padding:0 10px; }
.group .line + .line { border-top:1px solid var(--line); }
button.line { width:100%; border:0; background:transparent; color:inherit; font:inherit; text-align:left; }
button.line:hover { background:var(--muted); }
.icon { width:16px; height:16px; flex:none; color:var(--muted-fg); fill:none; stroke:currentColor; stroke-width:2; stroke-linecap:round; stroke-linejoin:round; }
.grow { flex:1; min-width:0; }
.notice { position:relative; height:50px; padding-right:44px; gap:10px; }
.app { position:relative; width:22px; height:22px; flex:none; }
.app .icon { width:22px; height:22px; stroke-width:1.6; }
.mark { position:absolute; top:-2px; right:-2px; width:8px; height:8px; border-radius:50%; background:var(--danger); }
.t1 { display:flex; gap:5px; font-size:12.5px; white-space:nowrap; overflow:hidden; }
.t1 .proj { font-weight:600; flex:none; max-width:60%; overflow:hidden; text-overflow:ellipsis; }
.t1 .tab { color:var(--muted-fg); overflow:hidden; text-overflow:ellipsis; }
.t2 { display:flex; align-items:center; gap:5px; margin-top:3px; font-size:12px; color:var(--muted-fg); white-space:nowrap; overflow:hidden; }
.t2 span { overflow:hidden; text-overflow:ellipsis; }
.side { position:absolute; right:10px; top:0; bottom:0; display:flex; align-items:center; }
.ago { font-size:11px; color:var(--muted-fg); opacity:.7; }
.clear { display:none; width:20px; height:20px; border:0; border-radius:6px; background:transparent; color:var(--muted-fg); place-items:center; }
.clear:hover { background:var(--accent); color:var(--fg); }
.clear .icon { width:10px; height:10px; stroke-width:3; color:inherit; }
.notice:hover { background:var(--muted); }
.notice:hover .ago { display:none; } .notice:hover .clear { display:grid; }
.clearall { display:flex; justify-content:flex-end; padding:6px 11px 0; }
.clearall button { border:0; background:transparent; color:var(--muted-fg); font:inherit; font-size:12px; font-weight:500; }
.clearall button:hover { color:var(--fg); }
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
.divider { height:1px; background:var(--line); margin:10px 0 6px; }
.foot button.line { border-radius:10px; height:30px; min-height:30px; padding:0 11px; }
.hint { font-size:12px; color:var(--muted-fg); opacity:.7; }
`

const SCRIPT = `
const ICONS = ${JSON.stringify(ICONS)}
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const icon = (n) => '<svg class="icon" viewBox="0 0 24 24">' + ICONS[n] + '</svg>'
const act = (name, arg) => { window.open('orca-menubar://' + name + (arg === undefined ? '' : '/' + encodeURIComponent(arg))) }
const glyph = (state) => state === 'working' ? '<span class="spin"></span>'
  : '<svg class="glyph ' + state + '" viewBox="0 0 24 24">' + ICONS[state] + '</svg>'
const LABEL = { working: 'çalışıyor', waiting: 'bekliyor', done: 'bitti' }
window.render = (s) => {
  const parts = []
  const states = ['working', 'waiting', 'done'].filter((k) => s.counts[k] > 0).map((k) =>
    '<span class="state" title="Claude ' + LABEL[k] + '">' + glyph(k) + s.counts[k] + '</span>').join('')
  parts.push('<div class="header"><div class="logo">O</div><div class="grow"><div class="title">Orca</div>'
    + '<div class="sub">' + esc(s.project || 'Proje seçilmedi') + '</div></div><div class="states">' + states + '</div></div>')
  if (s.notices.length > 0) {
    parts.push('<div class="head">Bildirimler <span class="count">' + s.notices.length + '</span></div>')
    parts.push('<div class="group' + (s.notices.length > 5 ? ' scroll' : '') + '">' + s.notices.map((n) =>
      '<div class="line notice" data-act="open" data-arg="' + esc(n.key) + '">'
      + '<span class="app">' + icon('terminal') + '<span class="mark"></span></span>'
      + '<span class="grow"><div class="t1"><span class="proj">' + esc(n.project) + '</span><span class="tab">' + esc(n.tab) + '</span></div>'
      + '<div class="t2">' + (n.state ? glyph(n.state) : '') + '<span>' + esc(n.line) + '</span></div></span>'
      + '<span class="side"><span class="ago">' + esc(n.ago) + '</span>'
      + '<button class="clear" title="Temizle" data-act="clear" data-arg="' + esc(n.key) + '">' + icon('x') + '</button></span></div>'
    ).join('') + '</div>')
    parts.push('<div class="clearall"><button data-act="clear-all">Hepsini temizle</button></div>')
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
  const el = e.target.closest('button[data-act]') || e.target.closest('[data-act]')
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
  | { kind: 'open'; key: string }
  | { kind: 'clear'; key: string }
  | { kind: 'clear-all' }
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
    case 'open':
    case 'clear':
      return arg ? { kind: verb, key: arg } : null
    case 'clear-all':
    case 'settings':
    case 'quit':
    case 'close':
      return arg === undefined ? { kind: verb } : null
    default:
      return null
  }
}
