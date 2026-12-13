import type * as Monaco from 'monaco-editor'

type Editor = Monaco.editor.ICodeEditor

const WARM_EVERY_MS = 60_000
const warmedAt = new Map<string, number>()

/** Starts the language server for this file ahead of the first ⌘-click; a cold load takes seconds on a large project. */
function warm(
  editor: Editor,
  languages: string[],
  modelFilePath: (uri: Monaco.Uri) => string | null
): void {
  const api = window.orcaCustomLsp
  const model = editor.getModel()
  const filePath = model ? modelFilePath(model.uri) : null
  if (!api || !model || !filePath || !languages.includes(model.getLanguageId())) {
    return
  }
  if (Date.now() - (warmedAt.get(filePath) ?? 0) < WARM_EVERY_MS) {
    return
  }
  warmedAt.set(filePath, Date.now())
  void api
    .request({
      op: 'warm',
      languageId: model.getLanguageId(),
      filePath,
      text: model.getValue(),
      line: 0,
      character: 0
    })
    .catch(() => {})
}

/** Warms on open, on file switch and on focus; focus also keeps an idle server from being swept. */
export function installLspWarmup(
  editor: Editor,
  languages: string[],
  modelFilePath: (uri: Monaco.Uri) => string | null
): void {
  const run = (): void => warm(editor, languages, modelFilePath)
  run()
  editor.onDidChangeModel(run)
  editor.onDidFocusEditorText(run)
}
