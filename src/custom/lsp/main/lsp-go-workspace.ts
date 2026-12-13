import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join, resolve } from 'node:path'

/** `use` takes only directories, so any relative path counts ("use backend/"); a replace target is a
 *  directory only when it starts with ./ or ../, otherwise it is a module path. */
function absolutize(rest: string, root: string, anyRelative = false): string {
  const match = /^(\s*)(?:"([^"]*)"|(\S+))(.*)$/.exec(rest)
  const path = match?.[2] ?? match?.[3]
  const relative = anyRelative
    ? !!path && !isAbsolute(path) && !path.startsWith('//')
    : !!path?.startsWith('.')
  if (!match || !path || !relative) {
    return rest
  }
  const quote = match[2] === undefined ? '' : '"'
  return `${match[1]}${quote}${resolve(root, path)}${quote}${match[4]}`
}

function rewriteReplace(line: string, root: string): string {
  const arrow = line.indexOf('=>')
  return arrow === -1 ? line : line.slice(0, arrow + 2) + absolutize(line.slice(arrow + 2), root)
}

/** go.work with relative use/replace paths made absolute, so it works from another directory. */
export function absolutizeGoWork(text: string, root: string): string {
  let block: string | null = null
  return text
    .split('\n')
    .map((line) => {
      const trimmed = line.trim()
      if (block) {
        if (trimmed.startsWith(')')) {
          block = null
          return line
        }
        return block === 'use' ? absolutize(line, root, true) : rewriteReplace(line, root)
      }
      const opener = /^(use|replace)\s*\(\s*$/.exec(trimmed)
      if (opener) {
        block = opener[1]
        return line
      }
      const single = /^(\s*use\s)(.*)$/.exec(line)
      if (single) {
        return single[1] + absolutize(single[2], root, true)
      }
      return /^\s*replace\s/.test(line) ? rewriteReplace(line, root) : line
    })
    .join('\n')
}

export type GoWorkCopy = { env: { GOWORK: string }; source: string; mtimeMs: number }

// The go command writes go.work.sum beside go.work even with -mod=readonly; gopls gets a private
// copy so the user's repo is never modified.
export function privateGoWork(root: string): GoWorkCopy | null {
  const source = join(root, 'go.work')
  if (!existsSync(source)) {
    return null
  }
  const dir = join(
    tmpdir(),
    'orca-custom-lsp',
    createHash('sha1').update(root).digest('hex').slice(0, 12)
  )
  mkdirSync(dir, { recursive: true })
  const target = join(dir, 'go.work')
  writeFileSync(target, absolutizeGoWork(readFileSync(source, 'utf8'), root))
  const userSum = join(root, 'go.work.sum')
  if (existsSync(userSum)) {
    writeFileSync(join(dir, 'go.work.sum'), readFileSync(userSum))
  }
  return { env: { GOWORK: target }, source, mtimeMs: statSync(source).mtimeMs }
}

export function goWorkChanged(copy: GoWorkCopy): boolean {
  return !existsSync(copy.source) || statSync(copy.source).mtimeMs !== copy.mtimeMs
}
