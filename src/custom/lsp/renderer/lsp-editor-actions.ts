import type * as Monaco from 'monaco-editor'

type Editor = Monaco.editor.ICodeEditor

export type LspEditorActionHandlers = {
  showUsages: (editor: Editor, view: 'panel' | 'popup') => void
  back: (editor: Editor) => void
  forward: (editor: Editor) => void
}

export function installLspEditorActions(
  monaco: typeof Monaco,
  handlers: LspEditorActionHandlers
): void {
  monaco.editor.addEditorAction({
    id: 'orca.custom.lsp.findUsages',
    label: 'Find Usages',
    // ⌥F7, as in JetBrains: a docked list that stays open.
    keybindings: [512 /* KeyMod.Alt */ | 65 /* KeyCode.F7 */],
    contextMenuGroupId: 'navigation',
    contextMenuOrder: 1.6,
    run: (target: Editor) => handlers.showUsages(target, 'panel')
  })
  monaco.editor.addEditorAction({
    id: 'orca.custom.lsp.showUsages',
    label: 'Show Usages',
    // ⌥⌘F7, as in JetBrains: the small list beside the cursor.
    keybindings: [512 /* KeyMod.Alt */ | 2048 /* KeyMod.CtrlCmd */ | 65 /* KeyCode.F7 */],
    contextMenuGroupId: 'navigation',
    contextMenuOrder: 1.65,
    run: (target: Editor) => handlers.showUsages(target, 'popup')
  })
  // ⌘[ / ⌘] walk the jump history as in JetBrains; they replace Monaco's outdent/indent chords.
  monaco.editor.addEditorAction({
    id: 'orca.custom.lsp.navigateBack',
    label: 'Navigate Back',
    keybindings: [2048 /* KeyMod.CtrlCmd */ | 92 /* KeyCode.BracketLeft */],
    run: (target: Editor) => handlers.back(target)
  })
  monaco.editor.addEditorAction({
    id: 'orca.custom.lsp.navigateForward',
    label: 'Navigate Forward',
    keybindings: [2048 /* KeyMod.CtrlCmd */ | 94 /* KeyCode.BracketRight */],
    run: (target: Editor) => handlers.forward(target)
  })
}
