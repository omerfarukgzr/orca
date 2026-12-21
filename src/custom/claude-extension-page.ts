// Scripts for Claude in Chrome's options page, shared by real Chrome and Orca's browser: no Electron, no I/O.
// Since extension 1.0.112 "Log out" sits in the account menu and its label follows an icon glyph on its
// own line; older versions show it as a plain button. Both are handled.

export type ExtensionLogin = 'in' | 'out'

const HAS_LABEL = `const has=(e,l)=>e.innerText.split("\\n").some(x=>x.trim()===l);`
const FIND = `${HAS_LABEL}const all=s=>[...document.querySelectorAll(s)];const logOut=all("button,a,[role=menuitem]").find(e=>has(e,"Log out"));const menu=document.querySelector("button[aria-haspopup=menu]");const logIn=all("button,a").find(e=>has(e,"Log in"));`

/** "in", "out", or "" while the page is still loading. */
export const LOGIN_STATE_JS = `(()=>{${FIND}return logOut||menu?"in":logIn?"out":""})()`

/** One step towards signing out: presses "Log out", or opens the account menu that holds it. Run until LOGIN_STATE_JS says "out". */
export const LOG_OUT_STEP_JS = `(()=>{${FIND}if(logOut){logOut.click();return "pressed"}if(menu&&menu.getAttribute("aria-expanded")!=="true"){menu.click();return "opened"}return "wait"})()`

export const LOG_IN_JS = `(()=>{${FIND}logIn?.click();return "ok"})()`

export function parseExtensionLogin(value: unknown): ExtensionLogin | null {
  return value === 'in' || value === 'out' ? value : null
}

/** Written as the bound account when the extension's login is known to be wrong or unknown; unlike a
 *  missing marker (the feature's first run) it makes the next follow sign the extension in. */
export const UNBOUND = 'none'
