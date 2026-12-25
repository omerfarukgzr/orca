import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { AgentHookServer } from '../../../agent-hook-server'
import { buildBody, PANE, postHookEvent } from '../../server.test-fixtures'

vi.mock('../../../../../telemetry/client', () => ({ track: vi.fn() }))
vi.mock('../../../../../telemetry/cohort-classifier', () => ({ getCohortAtEmit: () => ({}) }))

const FIRST = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const JOB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
let root: string
let server: AgentHookServer

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'orca-forked-answer-'))
  server = new AgentHookServer()
  await server.start({ env: 'production', userDataPath: join(root, 'orca') })
})

afterEach(() => {
  server.stop()
  rmSync(root, { recursive: true, force: true })
})

const row = () => server.getStatusSnapshot().find((entry) => entry.paneKey === PANE)
const transcript = (id: string) => join(root, `${id}.jsonl`)

function write(id: string, ...records: Record<string, unknown>[]): void {
  writeFileSync(
    transcript(id),
    records.map((record) => `${JSON.stringify({ sessionId: id, ...record })}\n`).join('')
  )
}

const said = (text: string) => ({
  type: 'assistant',
  message: { role: 'assistant', content: [{ type: 'text', text }] }
})

function terminal(state: 'working' | 'done', outcome?: 'success' | 'interruption'): void {
  const current = row()
  server.ingestTerminalStatus({
    paneKey: PANE,
    tabId: current?.tabId,
    worktreeId: current?.worktreeId,
    payload: {
      state,
      prompt: '',
      agentType: 'claude',
      mainAgent: { state, stateStartedAt: Date.now(), ...(outcome ? { outcome } : {}) }
    }
  })
}

async function firstTurn(): Promise<void> {
  for (const event of [
    { hook_event_name: 'UserPromptSubmit', prompt: 'first' },
    { hook_event_name: 'Stop', last_assistant_message: 'First answer.' }
  ]) {
    await postHookEvent(
      server,
      buildBody({ session_id: FIRST, transcript_path: transcript(FIRST), ...event })
    )
  }
}

async function moveToJob(): Promise<void> {
  await firstTurn()
  write(FIRST, { type: 'continued-in', continuedInSessionId: JOB })
  write(JOB, said('Job answer.\n\n🔇 Short line.'))
  await server.checkAgentPresence(PANE)
  expect(row()?.providerSession?.id).toBe(JOB)
}

it("takes a background job's answer from its transcript when the terminal reports the finish", async () => {
  await moveToJob()
  terminal('working')
  terminal('done', 'success')
  await vi.waitFor(() => expect(row()?.lastAssistantMessage).toBe('Job answer.\n\n🔇 Short line.'))
  expect(row()?.state).toBe('done')
})

it('reads nothing for an interrupted turn', async () => {
  await moveToJob()
  terminal('working')
  terminal('done', 'interruption')
  await new Promise((resolve) => setTimeout(resolve, 100))
  expect(row()?.lastAssistantMessage).toBeUndefined()
})
