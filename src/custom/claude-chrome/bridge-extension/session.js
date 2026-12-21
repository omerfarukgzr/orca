// Orca Chrome köprüsü: the claude.ai session commands Orca sends when its Claude account changes
// (chrome-follow.ts). Orca reads the cookies, keeps them encrypted, and writes back the target
// account's. Only claude.ai cookies are read, removed or written, whatever a command carries.
// No sign-out request is sent: that would end the session Orca keeps.

const CLAUDE_EXTENSION = 'fcoeoabgfenejglbffodgkkbkcdhcgfn'
const LOGIN_URL = 'https://claude.ai/login'

// claude.ai or a name under it; never "evilclaude.ai" or "claude.ai.evil.com".
export function isClaudeDomain(domain) {
  if (typeof domain !== 'string') {
    return false
  }
  const d = domain.trim().toLowerCase().replace(/^\./, '')
  return d === 'claude.ai' || d.endsWith('.claude.ai')
}

const isClaudeCookie = (c) =>
  !!c && typeof c === 'object' && isClaudeDomain(c.domain) && typeof c.name === 'string'

const urlOf = (c) => `https://${c.domain.replace(/^\./, '')}${c.path || '/'}`

// The fields chrome.cookies.set accepts: a host-only cookie has no domain, a session cookie no expiry.
export function setDetails(c) {
  const d = {
    url: urlOf(c),
    name: c.name,
    value: c.value,
    path: c.path,
    secure: c.secure,
    httpOnly: c.httpOnly,
    sameSite: c.sameSite
  }
  if (!c.hostOnly) {
    d.domain = c.domain
  }
  if (!c.session && c.expirationDate) {
    d.expirationDate = c.expirationDate
  }
  if (c.partitionKey) {
    d.partitionKey = c.partitionKey
  }
  return d
}

const claudeCookies = async () =>
  (await chrome.cookies.getAll({ domain: 'claude.ai' })).filter(isClaudeCookie)

// `rejected`: the server refused the session, so the cookie is dead and nothing is worth saving.
async function currentAccount() {
  try {
    const r = await fetch('https://claude.ai/api/account', {
      credentials: 'include',
      cache: 'no-store'
    })
    if (r.status === 401 || r.status === 403) {
      return { rejected: true }
    }
    if (!r.ok) {
      return null
    }
    const a = await r.json()
    return { id: a.uuid || null, email: a.email_address || null }
  } catch {
    return null
  }
}

async function read() {
  const cookies = await claudeCookies()
  const account = await currentAccount()
  const rejected = !!(account && account.rejected)
  return {
    cookies,
    hasSession: !rejected && cookies.some((c) => c.name === 'sessionKey'),
    account: rejected ? null : account
  }
}

// An empty list signs Chrome out of claude.ai and opens its login page: the first sign-in of an account.
async function write(list) {
  const cookies = Array.isArray(list) ? list.filter(isClaudeCookie) : []
  const refused = (Array.isArray(list) ? list.length : 0) - cookies.length
  const old = await claudeCookies()
  await Promise.all(
    old.map((c) =>
      chrome.cookies
        .remove({
          url: urlOf(c),
          name: c.name,
          ...(c.partitionKey ? { partitionKey: c.partitionKey } : {})
        })
        .catch(() => null)
    )
  )
  let failed = 0
  for (const c of cookies) {
    try {
      if (!(await chrome.cookies.set(setDetails(c)))) {
        failed++
      }
    } catch {
      failed++
    }
  }
  const tabs = await chrome.tabs.query({ url: ['https://claude.ai/*'] })
  await Promise.all(tabs.map((t) => chrome.tabs.reload(t.id).catch(() => {})))
  if (!cookies.length) {
    await chrome.tabs.create({ url: LOGIN_URL })
  }
  return { failed, refused, reloaded: tabs.length }
}

export const isSessionCommand = (cmd) =>
  cmd === 'claude_session_read' ||
  cmd === 'claude_session_write' ||
  cmd === 'claude_login_open' ||
  cmd === 'claude_extension_open'

// The reply's body for one command; `ok: false` with the reason when it failed.
export async function handleSession(m) {
  try {
    if (m.cmd === 'claude_session_read') {
      return { ok: true, ...(await read()) }
    }
    if (m.cmd === 'claude_session_write') {
      return { ok: true, ...(await write(m.cookies)) }
    }
    if (m.cmd === 'claude_login_open') {
      await chrome.tabs.create({ url: LOGIN_URL })
      return { ok: true }
    }
    if (m.cmd === 'claude_extension_open') {
      // Claude in Chrome keeps its own login: Orca presses the buttons on its options page, or the user does.
      await chrome.tabs.create({
        url: `chrome-extension://${CLAUDE_EXTENSION}/options.html`,
        active: m.active !== false
      })
      return { ok: true }
    }
    return { ok: false, error: 'unknown_command' }
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) }
  }
}
