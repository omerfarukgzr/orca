import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { CustomLspRequest, CustomLspResponse } from '../lsp-types'
import { LspConnection } from './lsp-connection'
import { goWorkChanged, privateGoWork, type GoWorkCopy } from './lsp-go-workspace'
import { hoverText, isRecord, toLocations } from './lsp-results'
import { findBinary, refreshSearchPath, searchPath, widenSearchPathSync } from './lsp-search-path'

type ServerSpec = {
  id: string
  binary: string
  args: string[]
  rootMarkers: string[]
}

const GOPLS: ServerSpec = {
  id: 'gopls',
  binary: 'gopls',
  args: ['serve'],
  rootMarkers: ['go.work', 'go.mod']
}
const VTSLS: ServerSpec = {
  id: 'vtsls',
  binary: 'vtsls',
  args: ['--stdio'],
  rootMarkers: ['pnpm-workspace.yaml', '.git', 'package.json']
}

const SERVERS: Record<string, ServerSpec> = {
  go: GOPLS,
  typescript: VTSLS,
  javascript: VTSLS
}

/** What the server expects in didOpen; Monaco calls .tsx/.jsx plain typescript/javascript. */
function lspLanguageId(filePath: string, languageId: string): string {
  if (filePath.endsWith('.tsx')) {
    return 'typescriptreact'
  }
  if (filePath.endsWith('.jsx')) {
    return 'javascriptreact'
  }
  return languageId
}

type OpenDocument = { version: number; text: string }

type Server = {
  root: string
  connection: LspConnection
  ready: Promise<void>
  documents: Map<string, OpenDocument>
  activeProgress: Set<string | number>
  lastUsed: number
  goWork: GoWorkCopy | null
}

const servers = new Map<string, Server>()
const IDLE_MS = 30 * 60_000
let idleSweep: ReturnType<typeof setInterval> | null = null

// Language servers hold a whole project in memory; stop the ones nobody has asked for in a while.
function sweepIdleServers(): void {
  for (const [key, server] of servers) {
    if (Date.now() - server.lastUsed > IDLE_MS) {
      server.connection.dispose()
      servers.delete(key)
    }
  }
  if (servers.size === 0 && idleSweep) {
    clearInterval(idleSweep)
    idleSweep = null
  }
}
const missingBinaries = new Set<string>()

function nearestDirWith(filePath: string, marker: string): string | null {
  let dir = dirname(filePath)
  for (;;) {
    if (existsSync(join(dir, marker))) {
      return dir
    }
    const parent = dirname(dir)
    if (parent === dir) {
      return null
    }
    dir = parent
  }
}

/** Earlier markers win (go.work over go.mod), so one server covers a whole workspace. */
function findRoot(filePath: string, markers: string[]): string {
  for (const marker of markers) {
    const dir = nearestDirWith(filePath, marker)
    if (dir) {
      return dir
    }
  }
  return dirname(filePath)
}

function startServer(spec: ServerSpec, binary: string, root: string): Server {
  const goWork = spec.id === GOPLS.id ? privateGoWork(root) : null
  const connection = new LspConnection(binary, spec.args, root, {
    ...process.env,
    PATH: searchPath(),
    ...goWork?.env
  })
  const server: Server = {
    root,
    connection,
    documents: new Map(),
    activeProgress: new Set(),
    lastUsed: Date.now(),
    goWork,
    ready: Promise.resolve()
  }
  connection.onNotification('$/progress', (params) => {
    if (!isRecord(params) || !isRecord(params.value)) {
      return
    }
    const { token } = params
    if (typeof token !== 'string' && typeof token !== 'number') {
      return
    }
    if (params.value.kind === 'begin') {
      server.activeProgress.add(token)
    } else if (params.value.kind === 'end') {
      server.activeProgress.delete(token)
    }
  })
  const rootUri = pathToFileURL(root).toString()
  server.ready = connection
    .request(
      'initialize',
      {
        processId: process.pid,
        rootUri,
        workspaceFolders: [{ uri: rootUri, name: root }],
        capabilities: {
          window: { workDoneProgress: true },
          textDocument: {
            synchronization: { didSave: false },
            definition: { linkSupport: true },
            references: {},
            hover: { contentFormat: ['markdown', 'plaintext'] }
          },
          workspace: { workspaceFolders: true, configuration: true }
        },
        initializationOptions: {}
      },
      60000
    )
    .then(() => connection.notify('initialized', {}))
  return server
}

async function serverFor(request: CustomLspRequest): Promise<Server | CustomLspResponse> {
  const spec = SERVERS[request.languageId]
  if (!spec) {
    return { ok: false, reason: 'unsupported' }
  }
  await refreshSearchPath()
  const binary = findBinary(spec.binary)
  if (!binary) {
    const first = !missingBinaries.has(spec.binary)
    missingBinaries.add(spec.binary)
    return { ok: false, reason: 'not-installed', message: first ? spec.binary : undefined }
  }
  const root = findRoot(request.filePath, spec.rootMarkers)
  const key = `${spec.id}:${root}`
  const existing = servers.get(key)
  if (existing && !existing.connection.exited) {
    if (!existing.goWork || !goWorkChanged(existing.goWork)) {
      return existing
    }
    existing.connection.dispose()
  }
  const server = startServer(spec, binary, root)
  servers.set(key, server)
  return server
}

function syncDocument(server: Server, request: CustomLspRequest): string {
  const uri = pathToFileURL(request.filePath).toString()
  const doc = server.documents.get(uri)
  if (!doc) {
    server.documents.set(uri, { version: 1, text: request.text })
    server.connection.notify('textDocument/didOpen', {
      textDocument: {
        uri,
        languageId: lspLanguageId(request.filePath, request.languageId),
        version: 1,
        text: request.text
      }
    })
  } else if (doc.text !== request.text) {
    doc.version += 1
    doc.text = request.text
    server.connection.notify('textDocument/didChange', {
      textDocument: { uri, version: doc.version },
      contentChanges: [{ text: request.text }]
    })
  }
  return uri
}

export async function handleCustomLspRequest(
  request: CustomLspRequest
): Promise<CustomLspResponse> {
  if (!existsSync(request.filePath)) {
    return { ok: false, reason: 'unsupported' }
  }
  const server = await serverFor(request)
  if (!('connection' in server)) {
    return server
  }
  try {
    await server.ready
  } catch (error) {
    return { ok: false, reason: 'error', message: String(error) }
  }
  server.lastUsed = Date.now()
  idleSweep ??= setInterval(sweepIdleServers, 5 * 60_000)
  const uri = syncDocument(server, request)
  const params = {
    textDocument: { uri },
    position: { line: request.line, character: request.character }
  }
  const indexing = server.activeProgress.size > 0
  try {
    if (request.op === 'hover') {
      return {
        ok: true,
        hover: hoverText(await server.connection.request('textDocument/hover', params, 8000))
      }
    }
    const result =
      request.op === 'definition'
        ? await server.connection.request('textDocument/definition', params)
        : await server.connection.request('textDocument/references', {
            ...params,
            context: { includeDeclaration: false }
          })
    return { ok: true, locations: toLocations(result), indexing }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return message === 'timeout' && indexing
      ? { ok: false, reason: 'indexing' }
      : { ok: false, reason: 'error', message }
  }
}

/** Monaco language ids whose server binary is installed, for the synchronous editor-setup check. */
export function availableCustomLspLanguages(): string[] {
  widenSearchPathSync()
  return Object.entries(SERVERS)
    .filter(([, spec]) => findBinary(spec.binary) !== null)
    .map(([language]) => language)
}

export function disposeCustomLspServers(): void {
  if (idleSweep) {
    clearInterval(idleSweep)
    idleSweep = null
  }
  for (const server of servers.values()) {
    server.connection.dispose()
  }
  servers.clear()
}
