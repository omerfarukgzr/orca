// Pure decisions of the Chrome follow (Cave's BrowserSession, D-chrome-9): no Electron, no I/O.

export type KnownAccount = { id: string; email: string }
export type BrowserAccount = { id?: string | null; email?: string | null } | null | undefined

/** keep: Chrome is already on the target. refuse: a session nobody here owns, saving it under a
 *  guess could lose it. swap: save the current one under `saveAs` (null: nothing to save), load the target's. */
export type SwitchPlan =
  | { kind: 'keep' }
  | { kind: 'refuse' }
  | { kind: 'swap'; saveAs: string | null }

export function planSwitch(
  hasSession: boolean,
  browserAccount: string | null,
  target: string
): SwitchPlan {
  if (browserAccount === target) {
    return { kind: 'keep' }
  }
  if (hasSession && browserAccount === null) {
    return { kind: 'refuse' }
  }
  return { kind: 'swap', saveAs: hasSession ? browserAccount : null }
}

/** Which known account the browser's claude.ai login is: by id, then by e-mail. */
export function resolveAccount(account: BrowserAccount, known: KnownAccount[]): string | null {
  if (!account) {
    return null
  }
  if (account.id && known.some((k) => k.id === account.id)) {
    return account.id
  }
  const email = account.email?.trim().toLowerCase()
  return (email && known.find((k) => k.email.trim().toLowerCase() === email)?.id) || null
}

/** claude.ai shows the consent page in the browser's language: a Turkish Chrome says "Yetkilendir". */
export const AUTHORIZE_LABELS = ['Authorize', 'Yetkilendir'] as const

export function authorizeLabel(buttons: readonly string[]): string | null {
  return AUTHORIZE_LABELS.find((label) => buttons.includes(label)) ?? null
}

export type Consent = 'authorize' | 'wrongAccount' | 'wait'

/** Whole e-mail addresses in the text, lower-cased; trailing dots of a sentence are not part of one. */
export function emailsIn(text: string): string[] {
  const found = text.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g) ?? []
  return found.map((e) => e.toLowerCase())
}

/** Only the account Claude Code just switched to may be authorized; the account line is matched by e-mail. */
export function consentVerdict(
  pageText: string,
  buttons: readonly string[],
  email: string
): Consent {
  if (!authorizeLabel(buttons)) {
    return 'wait'
  }
  const shown = emailsIn(pageText)
  if (shown.length === 0) {
    return 'wait'
  }
  // Every address on the page must be the target's: "xali@example.com" or a second account never passes.
  const want = email.trim().toLowerCase()
  return want && shown.every((e) => e === want) ? 'authorize' : 'wrongAccount'
}

/** The Cave extension's id: its `/ext` socket is accepted only from this origin, on loopback. */
export const CAVE_EXTENSION_ORIGIN = 'chrome-extension://ebecefabekpnfjlmcnehlkhinggojfpo'

export function allowsExtension(
  origin: string | undefined,
  remoteAddress: string | undefined
): boolean {
  if (origin !== CAVE_EXTENSION_ORIGIN || !remoteAddress) {
    return false
  }
  return (
    remoteAddress === '::1' ||
    remoteAddress.startsWith('127.') ||
    remoteAddress.startsWith('::ffff:127.')
  )
}

export type ScriptError = 'automation_denied' | 'no_javascript' | 'not_running' | 'failed'

/** osascript's stderr, sorted into what the user can fix. Chrome may answer in Turkish. */
export function classifyScriptError(stderr: string): ScriptError {
  const s = stderr.toLowerCase()
  if (s.includes('-1743') || s.includes('not authorized') || s.includes('yetkili değil')) {
    return 'automation_denied'
  }
  if (s.includes('javascript')) {
    return 'no_javascript'
  }
  if (s.includes('-600') || s.includes('isn’t running') || s.includes("isn't running")) {
    return 'not_running'
  }
  return 'failed'
}

/** Where the follow stopped. Extension steps come from the button pressing, the rest from the swap. */
export type ChromeStep =
  | 'port_busy'
  | 'no_extension'
  | 'unknown_browser_account'
  | 'save_failed'
  | 'write_failed'
  | 'sign_in_timeout'
  | 'consent_open'
  | 'extension_manual'
  | ScriptError

/** The account menu's line: the reason and the one thing the user does. Never page text or cookies. */
export function chromeFailureText(step: ChromeStep, email: string): string {
  const why = ((): string => {
    switch (step) {
      case 'port_busy':
        return 'Cave eklentisinin adresi (5200) başka bir programda. Cave açıksa kapat, sonra hesabı yeniden seç.'
      case 'no_extension':
        return 'Chrome’daki Cave eklentisi bağlanmadı. Chrome’u aç; eklenti bağlanınca geçiş kendiliğinden sürer.'
      case 'unknown_browser_account':
        return 'Chrome’daki claude.ai hesabı Orca’da kayıtlı değil, kaybolmasın diye değiştirilmedi. O hesabı Orca’ya ekle.'
      case 'save_failed':
        return 'Chrome’daki claude.ai oturumu saklanamadı. Orca’yı yeniden aç, geçiş kendiliğinden sürer.'
      case 'write_failed':
        return 'Chrome’daki claude.ai oturumu değiştirilemedi. Chrome açıkken hesabı yeniden seç.'
      case 'sign_in_timeout':
        return `Chrome’da claude.ai’ye ${email} ile giriş yapılmadı. Giriş yap, sonra hesabı yeniden seç.`
      case 'automation_denied':
        return 'Orca’nın Chrome’u yönetme izni yok. Sistem Ayarları › Gizlilik ve Güvenlik › Otomasyon’da Orca altında Google Chrome’u aç.'
      case 'no_javascript':
        return 'Chrome’da Görünüm › Geliştirici › “Apple Events’ten JavaScript’e izin ver”i aç, sonra hesabı yeniden seç.'
      case 'not_running':
        return 'Chrome kapandı. Chrome’u aç, sonra hesabı yeniden seç.'
      case 'consent_open':
        return `Claude eklentisi otomatik geçmedi: açık yetki sayfasında ${email} yazıyorsa Yetkilendir’e (Authorize) bas.`
      case 'extension_manual':
      case 'failed':
        return `Claude eklentisi otomatik geçmedi: açılan sayfada Log out de, sonra ${email} ile giriş yap.`
    }
  })()
  return `Chrome geçmedi: ${why}`
}

export function chromeWaitingText(email: string): string {
  return `Chrome’da claude.ai’ye ${email} ile giriş yap, gerisini Orca yapar.`
}

/** Failures a later try can fix keep the switch pending; the extension's next hello takes it up. */
export function keepsPending(step: ChromeStep): boolean {
  return step === 'no_extension' || step === 'save_failed' || step === 'write_failed'
}
