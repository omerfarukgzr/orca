function toSlashes(path: string): string {
  return path.replaceAll('\\', '/')
}

/** Path shown to the user: relative to the worktree when inside it, otherwise as given. */
export function displayPath(filePath: string, rootPath: string | null): string {
  const file = toSlashes(filePath)
  const root = rootPath ? toSlashes(rootPath).replace(/\/+$/, '') : null
  return root && file.startsWith(`${root}/`) ? file.slice(root.length + 1) : file
}

/** File name plus its folder, so same-named files (cmd/a/main.go, cmd/b/main.go) stay distinguishable. */
export function fileAndFolder(
  filePath: string,
  rootPath: string | null
): { name: string; folder: string } {
  const shown = displayPath(filePath, rootPath)
  const slash = shown.lastIndexOf('/')
  return slash === -1
    ? { name: shown, folder: '' }
    : { name: shown.slice(slash + 1), folder: shown.slice(0, slash) }
}
