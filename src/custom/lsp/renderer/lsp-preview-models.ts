// Monaco's ⌘-hover asks its model registry for the definition's file to draw a preview, and rejects with
// "Model not found" when that file is not open in a tab. These hidden models carry just the lines the
// preview needs, under their own scheme so they never collide with the file:// models Orca's editor owns.
import type * as Monaco from 'monaco-editor'
import type { CustomLspLocation } from '../lsp-types'

export const LSP_PREVIEW_SCHEME = 'orca-lsp'
const MAX_PREVIEW_MODELS = 20

const previews = new Map<string, Monaco.editor.ITextModel>()

export function previewUri(monaco: typeof Monaco, filePath: string): Monaco.Uri {
  return monaco.Uri.from({ scheme: LSP_PREVIEW_SCHEME, path: filePath })
}

/** Lines outside the definition stay blank, so Monaco's line numbers match the real file. */
function previewText(location: CustomLspLocation, base: string[] = []): string {
  const lines = [...base]
  const context = location.context ?? []
  while (lines.length < location.startLine + context.length) {
    lines.push('')
  }
  lines.splice(location.startLine, context.length, ...context)
  return lines.join('\n')
}

/** Makes sure Monaco can resolve `uri` for the hover preview; plaintext so no language worker wakes up. */
export function ensurePreviewModel(
  monaco: typeof Monaco,
  uri: Monaco.Uri,
  location: CustomLspLocation
): void {
  if (!location.context?.length) {
    return
  }
  const key = uri.toString()
  const existing = previews.get(key)
  if (existing && !existing.isDisposed()) {
    previews.delete(key)
    previews.set(key, existing)
    // Another definition in the same file may sit elsewhere: add its lines next to the ones already there.
    existing.setValue(previewText(location, existing.getLinesContent()))
    return
  }
  if (monaco.editor.getModel(uri)) {
    return
  }
  while (previews.size >= MAX_PREVIEW_MODELS) {
    const [oldestKey, oldest] = previews.entries().next().value as [
      string,
      Monaco.editor.ITextModel
    ]
    previews.delete(oldestKey)
    if (!oldest.isDisposed() && !oldest.isAttachedToEditor()) {
      oldest.dispose()
    }
  }
  previews.set(key, monaco.editor.createModel(previewText(location), 'plaintext', uri))
}

/** The uri Monaco gets for a definition: the source model, an open tab's model, or a hidden preview model. */
export function targetUri(
  monaco: typeof Monaco,
  location: CustomLspLocation,
  model: Monaco.editor.ITextModel,
  sameFile: (filePath: string, model: Monaco.editor.ITextModel) => boolean
): Monaco.Uri {
  if (sameFile(location.filePath, model)) {
    return model.uri
  }
  const open = monaco.editor
    .getModels()
    .find(
      (candidate) =>
        candidate.uri.scheme !== LSP_PREVIEW_SCHEME && sameFile(location.filePath, candidate)
    )
  if (open) {
    return open.uri
  }
  const uri = previewUri(monaco, location.filePath)
  ensurePreviewModel(monaco, uri, location)
  return uri
}
