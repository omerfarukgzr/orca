export const CUSTOM_LSP_CHANNEL = 'orca-custom:lsp'
export const CUSTOM_LSP_AVAILABLE_CHANNEL = 'orca-custom:lsp-available'

/** warm: start the server and open the file, so the project is loaded before the first ⌘-click. */
export type CustomLspOp = 'definition' | 'references' | 'hover' | 'warm'

export type CustomLspRequest = {
  op: CustomLspOp
  languageId: string
  filePath: string
  text: string
  /** Zero-based LSP position. */
  line: number
  character: number
}

export type CustomLspLocation = {
  filePath: string
  /** Zero-based LSP range. */
  startLine: number
  startCharacter: number
  endLine: number
  endCharacter: number
  preview: string
  /** Definitions only: source lines from startLine on, for Monaco's ⌘-hover preview of files not open in a tab. */
  context?: string[]
}

export type CustomLspResponse =
  | { ok: true; locations?: CustomLspLocation[]; hover?: string | null; indexing?: boolean }
  | { ok: false; reason: 'unsupported' | 'not-installed' | 'indexing' | 'error'; message?: string }

export type CustomLspBridge = {
  request: (request: CustomLspRequest) => Promise<CustomLspResponse>
  /** Synchronous, asked once at editor setup. */
  status: () => CustomLspStatus
}

/** enabled: the Settings › Kişisel switch; languages: Monaco ids whose server binary is installed. */
export type CustomLspStatus = { enabled: boolean; languages: string[] }

declare global {
  // oxlint-disable-next-line typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface Window {
    orcaCustomLsp?: CustomLspBridge
    /** Dev builds only: lets CDP scenario scripts reach the editor. */
    __orcaCustomLspMonaco?: unknown
  }
}
