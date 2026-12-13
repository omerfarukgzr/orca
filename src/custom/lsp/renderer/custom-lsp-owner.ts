/** Monaco models whose definitions and hovers come from the custom language server. Upstream's tree-sitter
 *  providers stand down for these, or Monaco merges both answers and peeks instead of jumping. Only local
 *  `file:` models are claimed: SSH and other `vscode-remote` models get no answer from the custom server,
 *  so upstream keeps serving them. */
const owned = new Set<string>()

type OwnedModel = {
  readonly uri: { readonly scheme: string }
  getLanguageId(): string
}

export function claimCustomLspLanguages(languages: string[]): void {
  for (const language of languages) {
    owned.add(language)
  }
}

export function customLspOwns(model: OwnedModel): boolean {
  return model.uri.scheme === 'file' && owned.has(model.getLanguageId())
}
