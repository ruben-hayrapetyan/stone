/**
 * Files other than notes that Stone opens in a plain editor, as VS Code
 * would: code, data and plain text in the vault. Notes, documents and
 * pictures each have their own view and stay with it.
 */

const TEXT_EXTENSIONS = new Set([
  'txt', 'csv', 'tsv', 'json', 'jsonc', 'yaml', 'yml', 'toml', 'ini', 'cfg', 'conf', 'env', 'xml',
  'py', 'js', 'mjs', 'cjs', 'jsx', 'ts', 'tsx', 'sh', 'bash', 'zsh', 'ps1', 'rb', 'php', 'pl', 'lua',
  'r', 'go', 'rs', 'c', 'h', 'cpp', 'hpp', 'cc', 'swift', 'java', 'kt', 'scala', 'sql', 'css', 'scss', 'html'
])

/** Folders full of files nobody means to open from the notes: tools' own, and installed dependencies. */
const SKIPPED = new Set(['node_modules', '__pycache__', 'venv'])

export function isTextFile(name: string): boolean {
  const base = name.split('/').pop()!
  const dot = base.lastIndexOf('.')
  return dot > 0 && TEXT_EXTENSIONS.has(base.slice(dot + 1).toLowerCase())
}

export function skipFolder(name: string): boolean {
  return name.startsWith('.') || SKIPPED.has(name)
}
