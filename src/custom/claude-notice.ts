// Cave-style Claude notifications: project as title, "✅ Bitti · <tab>" subtitle, the answer's 🔇/🔊 line as body.
// Port of Cave's RemoteChat/ClaudeNotice.swift; pure so the text can be tested without Electron.

export type ClaudeNoticeInput = {
  source: string
  agentType?: string
  agentState?: string
  agentTurnOutcome?: string
  agentLastAssistantMessage?: string
  agentPrompt?: string
  agentToolName?: string
  agentToolInput?: string
  agentPendingPrompt?: { question: string } | { approval: true }
  agentFailure?: unknown
  repoLabel?: string
  worktreeLabel?: string
  terminalTitle?: string
}

export type ClaudeNotice = { title: string; subtitle: string; body: string }

export const CLAUDE_NOTICE_BODY_LIMIT = 180
const TAB_LIMIT = 60

/** The notice, or null when the request is not a plain Claude finish or permission wait (Orca's text stays). */
export function makeClaudeNotice(req: ClaudeNoticeInput): ClaudeNotice | null {
  if (req.source !== 'agent-task-complete' || req.agentType !== 'claude' || req.agentFailure) {
    return null
  }
  let head: string
  let body: string
  if (req.agentState === 'blocked' || req.agentState === 'waiting') {
    head = '✋ İzin bekliyor'
    body = pendingText(req) ?? 'Claude senden cevap bekliyor.'
  } else if (
    req.agentState === 'done' &&
    (req.agentTurnOutcome === undefined || req.agentTurnOutcome === 'success')
  ) {
    head = '✅ Bitti'
    body = lastAnswer(req.agentLastAssistantMessage) ?? askedText(req) ?? 'Claude işini bitirdi.'
  } else {
    return null
  }
  const tab = cleanTabTitle(req.terminalTitle)
  const project = (req.repoLabel ?? req.worktreeLabel ?? '').trim()
  return {
    title: project || 'Orca',
    subtitle: tab ? `${head} · ${shorten(tab, TAB_LIMIT)}` : head,
    body
  }
}

/** The answer's last 🔇/🔊 line (icon dropped); otherwise its first non-table line. Code blocks are skipped. */
export function lastAnswer(text: string | undefined): string | null {
  if (!text?.trim()) {
    return null
  }
  const prose = text.replace(/```[\s\S]*?(```|$)/g, '\n')
  const lines = prose
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
  const spoken = lines.findLast((l) => l.startsWith('🔇') || l.startsWith('🔊'))
  if (spoken) {
    const s = clean(spoken.replace(/^(🔇|🔊)\uFE0F?/u, ''))
    if (s) {
      return shorten(s, CLAUDE_NOTICE_BODY_LIMIT)
    }
  }
  const first = lines.find((l) => !l.startsWith('|')) ?? lines[0] ?? ''
  const s = clean(first)
  return s ? shorten(s, CLAUDE_NOTICE_BODY_LIMIT) : null
}

/** With no answer to quote, the notice says which request is done. */
function askedText(req: ClaudeNoticeInput): string | null {
  const asked = clean(req.agentPrompt ?? '')
  return asked ? `İsteğin: ${shorten(asked, 90)}` : null
}

function pendingText(req: ClaudeNoticeInput): string | null {
  const pending = req.agentPendingPrompt
  if (pending && 'question' in pending && pending.question.trim()) {
    return shorten(clean(pending.question), CLAUDE_NOTICE_BODY_LIMIT)
  }
  const tool = req.agentToolName?.trim()
  if (!tool) {
    return null
  }
  const what = clean(req.agentToolInput ?? '')
  return shorten(what ? `${tool}: ${what}` : tool, CLAUDE_NOTICE_BODY_LIMIT)
}

/** Claude prefixes its terminal title with a status glyph (✳, spinner); the tab name is what follows. */
function cleanTabTitle(title: string | undefined): string {
  return clean((title ?? '').replace(/^[^\p{L}\p{N}]+/u, ''))
}

/** Markdown marks out, whitespace collapsed. */
function clean(s: string): string {
  return s
    .replace(/\*\*|__|`/g, '')
    .replace(/^\s*(#+|[-*•]|\d+[.)])\s+/, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .split(/\s+/)
    .filter(Boolean)
    .join(' ')
}

function shorten(s: string, limit: number): string {
  const chars = [...s]
  if (chars.length <= limit) {
    return s
  }
  const cut = chars.slice(0, limit - 1).join('')
  const space = cut.lastIndexOf(' ')
  const word = space > 0 ? cut.slice(0, space) : cut
  return `${word.replace(/[\s\p{P}]+$/u, '')}…`
}
