import type * as Monaco from 'monaco-editor'
import { toast } from 'sonner'
import type {
  CustomLspBridge,
  CustomLspLocation,
  CustomLspOp,
  CustomLspResponse
} from '../lsp-types'
import { openLspTarget, worktreeRootFor, type LspTarget } from './lsp-open-location'
import { navigateBack, navigateForward, recordJumpOrigin } from './lsp-navigation-history'
import { showUsagesPopup } from './UsagesPopup'
import { showUsagesPanel } from './UsagesPanel'
import { installLspEditorActions } from './lsp-editor-actions'
import { installLspWarmup } from './lsp-warmup'
import { claimCustomLspLanguages } from './custom-lsp-owner'
import { LSP_PREVIEW_SCHEME, targetUri } from './lsp-preview-models'
import { logDefinitionClick } from './lsp-click-log'

const LANGUAGES = ['go', 'typescript', 'javascript']
const CLICK_WINDOW_MS = 1500

type Editor = Monaco.editor.ICodeEditor
type OkResponse = Extract<CustomLspResponse, { ok: true }>
type MessageController = Monaco.editor.IEditorContribution & {
  showMessage?: (message: string, position: Monaco.IPosition) => void
}

function showMessage(editor: Editor, text: string, position: Monaco.IPosition): void {
  editor
    .getContribution<MessageController>('editor.contrib.messageController')
    ?.showMessage?.(text, position)
}

function bridge(): CustomLspBridge | null {
  return window.orcaCustomLsp ?? null
}

/** Local file path behind an Orca editor model, or null for models that are not files on this machine. */
export function modelFilePath(uri: Monaco.Uri): string | null {
  if (uri.scheme === 'file') {
    return uri.fsPath
  }
  if (uri.scheme === LSP_PREVIEW_SCHEME) {
    return uri.path
  }
  if (uri.scheme === 'vscode-remote' && !uri.authority.endsWith('-unc')) {
    return uri.path
  }
  return null
}

let pendingClick: { editor: Editor; position: Monaco.IPosition; at: number } | null = null
let indexingNoticeAt = 0

async function ask(
  op: CustomLspOp,
  model: Monaco.editor.ITextModel,
  position: Monaco.IPosition
): Promise<OkResponse | null> {
  const api = bridge()
  const filePath = modelFilePath(model.uri)
  if (!api || !filePath) {
    return null
  }
  const response = await api.request({
    op,
    languageId: model.getLanguageId(),
    filePath,
    text: model.getValue(),
    line: position.lineNumber - 1,
    character: position.column - 1
  })
  if (!response.ok) {
    if (response.reason === 'not-installed' && response.message) {
      toast.info(`${response.message} bulunamadı`, {
        description: 'Tanıma git ve kullanıldığı yerler bu dil için kapalı.'
      })
    } else if (response.reason === 'indexing') {
      notifyIndexing()
    }
    return null
  }
  if (response.indexing) {
    notifyIndexing()
  }
  return response
}

function notifyIndexing(): void {
  if (Date.now() - indexingNoticeAt > 10_000) {
    indexingNoticeAt = Date.now()
    toast.info('İndeksleniyor', { description: 'Sonuçlar indeks bitene kadar eksik olabilir.' })
  }
}

function sameFile(a: string, model: Monaco.editor.ITextModel): boolean {
  return modelFilePath(model.uri) === a
}

function toRange(monaco: typeof Monaco, location: CustomLspLocation): Monaco.IRange {
  return new monaco.Range(
    location.startLine + 1,
    location.startCharacter + 1,
    location.endLine + 1,
    location.endCharacter + 1
  )
}

function here(editor: Editor, position?: Monaco.IPosition | null): LspTarget | null {
  const model = editor.getModel()
  const at = position ?? editor.getPosition()
  const filePath = model ? modelFilePath(model.uri) : null
  return filePath && at ? { filePath, line: at.lineNumber, column: at.column } : null
}

function goTo(location: CustomLspLocation, origin: LspTarget | null): void {
  if (origin) {
    recordJumpOrigin(origin)
  }
  openLspTarget(
    {
      filePath: location.filePath,
      line: location.startLine + 1,
      column: location.startCharacter + 1,
      length:
        location.endLine === location.startLine
          ? location.endCharacter - location.startCharacter
          : 0
    },
    origin?.filePath ?? null
  )
}

type UsagesView = 'popup' | 'panel'

export async function showUsages(
  editor: Editor,
  view: UsagesView,
  position?: Monaco.IPosition
): Promise<void> {
  const model = editor.getModel()
  const at = position ?? editor.getPosition()
  if (!model || !at || !LANGUAGES.includes(model.getLanguageId())) {
    return
  }
  const response = await ask('references', model, at)
  if (!response) {
    return
  }
  const locations = response.locations ?? []
  const origin = here(editor, at)
  if (locations.length === 0) {
    showMessage(
      editor,
      response.indexing ? 'İndeksleniyor, birazdan tekrar dene' : 'Kullanıldığı yer bulunamadı',
      at
    )
    return
  }
  const word = model.getWordAtPosition(at)?.word ?? ''
  const rootPath = worktreeRootFor(origin?.filePath ?? null)
  if (view === 'panel') {
    showUsagesPanel({
      title: `${word}: ${locations.length} kullanım`,
      rootPath,
      locations,
      onPick: (location) => goTo(location, origin)
    })
    return
  }
  if (locations.length === 1) {
    goTo(locations[0], origin)
    return
  }
  const visible = editor.getScrolledVisiblePosition(at)
  const rect = editor.getDomNode()?.getBoundingClientRect()
  showUsagesPopup({
    title: `${word} kullanıldığı yerler (${locations.length})`,
    rootPath,
    x: (rect?.left ?? 0) + (visible?.left ?? 0),
    y: (rect?.top ?? 0) + (visible?.top ?? 0) + (visible?.height ?? 18) + 2,
    locations,
    onPick: (location) => goTo(location, origin)
  })
}

/** The ⌘-click that triggered this definition lookup, if any; hover-underline lookups have none. */
function consumeClick(model: Monaco.editor.ITextModel, position: Monaco.IPosition): Editor | null {
  const click = pendingClick
  if (
    !click ||
    Date.now() - click.at > CLICK_WINDOW_MS ||
    click.editor.getModel() !== model ||
    click.position.lineNumber !== position.lineNumber
  ) {
    return null
  }
  pendingClick = null
  return click.editor
}

function installEditor(editor: Editor): void {
  installLspWarmup(editor, LANGUAGES, modelFilePath)
  editor.onMouseDown((event) => {
    const mod = event.event.metaKey || event.event.ctrlKey
    const position = event.target.position
    pendingClick = mod && position ? { editor, position, at: Date.now() } : null
  })
}

export function installCustomLsp(monaco: typeof Monaco): void {
  if (import.meta.env.DEV) {
    // CDP scenario scripts reach the editor through this; dev builds only.
    window.__orcaCustomLspMonaco = monaco
  }
  const api = bridge()
  const status = api?.status()
  if (!status?.enabled) {
    return
  }
  claimCustomLspLanguages(LANGUAGES.filter((language) => status.languages.includes(language)))
  if (status.languages.includes('typescript')) {
    // vtsls sees the whole project; Monaco's worker sees only open tabs and would add duplicate or partial results.
    // Mode configuration is read once when TS first loads, so this must run before any TS model exists.
    for (const defaults of [
      monaco.typescript.typescriptDefaults,
      monaco.typescript.javascriptDefaults
    ]) {
      defaults.setModeConfiguration({
        ...defaults.modeConfiguration,
        definitions: false,
        references: false,
        hovers: false
      })
    }
  }
  installLspEditorActions(monaco, {
    showUsages: (editor, view) => void showUsages(editor, view),
    back: (editor) => void navigateBack(here(editor)),
    forward: (editor) => void navigateForward(here(editor))
  })
  monaco.editor.onDidCreateEditor((editor) => installEditor(editor))

  monaco.editor.registerEditorOpener({
    openCodeEditor(source, resource, selectionOrPosition) {
      const filePath = modelFilePath(resource)
      if (!filePath) {
        return false
      }
      const sourceModel = source.getModel()
      if (sourceModel && sameFile(filePath, sourceModel)) {
        return false
      }
      const start =
        selectionOrPosition && 'startLineNumber' in selectionOrPosition
          ? { line: selectionOrPosition.startLineNumber, column: selectionOrPosition.startColumn }
          : selectionOrPosition
            ? { line: selectionOrPosition.lineNumber, column: selectionOrPosition.column }
            : { line: 1, column: 1 }
      return openLspTarget(
        { filePath, ...start },
        sourceModel ? modelFilePath(sourceModel.uri) : null
      )
    }
  })

  for (const language of LANGUAGES) {
    monaco.languages.registerDefinitionProvider(language, {
      async provideDefinition(model, position) {
        const response = await ask('definition', model, position)
        const locations = response?.locations ?? []
        const self = locations.find(
          (location) =>
            sameFile(location.filePath, model) &&
            location.startLine + 1 === position.lineNumber &&
            location.startCharacter + 1 <= position.column &&
            location.endCharacter + 1 >= position.column
        )
        const clicked = locations.length > 0 ? consumeClick(model, position) : null
        if (clicked) {
          logDefinitionClick(locations, Boolean(self), sameFile(locations[0].filePath, model))
        }
        if (clicked && self) {
          // ⌘-click on a declaration lists its usages instead of jumping to itself, as JetBrains does.
          void showUsages(clicked, 'popup', position)
          return []
        }
        const origin = clicked ? here(clicked, position) : null
        if (origin) {
          recordJumpOrigin(origin)
        }
        return locations.map((location) => ({
          uri: targetUri(monaco, location, model, sameFile),
          range: toRange(monaco, location)
        }))
      }
    })

    monaco.languages.registerHoverProvider(language, {
      async provideHover(model, position) {
        const response = await ask('hover', model, position)
        if (!response?.hover) {
          return null
        }
        return { contents: [{ value: response.hover }] }
      }
    })
  }
}
