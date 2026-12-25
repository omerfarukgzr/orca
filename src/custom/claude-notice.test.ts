import { describe, expect, it } from 'vitest'
import { lastAnswer, makeClaudeNotice } from './claude-notice'

const base = {
  source: 'agent-task-complete',
  agentType: 'claude',
  repoLabel: 'hay360',
  worktreeLabel: 'main',
  terminalTitle: '✳ HD-2161 rapor düzeltmesi'
}

describe('makeClaudeNotice', () => {
  it('builds the Cave finish notice from the spoken line', () => {
    const notice = makeClaudeNotice({
      ...base,
      agentState: 'done',
      agentLastAssistantMessage:
        'Düzelttim.\n\n```ts\n🔇 kodun içindeki satır\n```\n\n| a | b |\n\n🔇 Rapor artık **doğru** tarihi gösteriyor.'
    })
    expect(notice).toEqual({
      title: 'hay360',
      subtitle: '✅ Bitti · HD-2161 rapor düzeltmesi',
      body: 'Rapor artık doğru tarihi gösteriyor.'
    })
  })

  it('falls back to the first prose line, shortened at a word', () => {
    const long = `| tablo |\n## Başlık ${'kelime '.repeat(60)}`
    const body = makeClaudeNotice({
      ...base,
      agentState: 'done',
      agentLastAssistantMessage: long
    })?.body
    expect(body?.startsWith('Başlık kelime')).toBe(true)
    expect([...(body ?? '')].length).toBeLessThanOrEqual(180)
    expect(body?.endsWith('kelime…')).toBe(true)
  })

  it('names the request when the answer never came', () => {
    const finish = { ...base, agentState: 'done' }
    expect(makeClaudeNotice({ ...finish, agentPrompt: 'raporu düzelt' })?.body).toBe(
      'İsteğin: raporu düzelt'
    )
    expect(makeClaudeNotice(finish)?.body).toBe('Claude işini bitirdi.')
  })

  it('names the waiting tool', () => {
    const notice = makeClaudeNotice({
      ...base,
      agentState: 'waiting',
      agentToolName: 'Bash',
      agentToolInput: 'git push'
    })
    expect(notice?.subtitle).toBe('✋ İzin bekliyor · HD-2161 rapor düzeltmesi')
    expect(notice?.body).toBe('Bash: git push')
  })

  it('leaves other agents, failures and bells to Orca', () => {
    expect(makeClaudeNotice({ ...base, agentType: 'codex', agentState: 'done' })).toBeNull()
    expect(
      makeClaudeNotice({ ...base, agentState: 'done', agentTurnOutcome: 'failure' })
    ).toBeNull()
    expect(makeClaudeNotice({ ...base, source: 'terminal-bell' })).toBeNull()
  })
})

describe('lastAnswer', () => {
  it('takes the last spoken line', () => {
    expect(lastAnswer('🔊 ilk\nara\n🔇️ son satır')).toBe('son satır')
  })
})
