/**
 * Where a page exported as HTML keeps the files it cannot take in (decision 479), as a browser's "save complete page"
 * does: a folder beside it named for it, `Plan files` beside `Plan.html`, each file under its own name. They were
 * written as `file:///Users/…` addresses, which opened on this computer only and showed its folders to anyone the
 * page was sent to.
 */
import path from 'node:path'

export function filesFolderOf(pagePath: string): string {
  const stem = path.basename(pagePath).replace(/\.html?$/i, '')
  return path.join(path.dirname(pagePath), `${stem} files`)
}

/**
 * The name each file has in the folder: its own, numbered before its extension where a file before it has the name.
 * Names that differ in case alone are the same name, as a Mac's disk reads them.
 */
export function namesBeside(files: readonly string[]): Map<string, string> {
  const names = new Map<string, string>()
  const taken = new Set<string>()
  for (const file of files) {
    if (names.has(file)) continue
    const own = path.basename(file)
    const dot = own.lastIndexOf('.')
    const [stem, extension] = dot > 0 ? [own.slice(0, dot), own.slice(dot)] : [own, '']
    let name = own
    for (let next = 2; taken.has(name.toLowerCase()); next++) name = `${stem} ${next}${extension}`
    taken.add(name.toLowerCase())
    names.set(file, name)
  }
  return names
}

/** The page's link to a file in the folder, relative so that it holds wherever the two are moved together. */
export function hrefBeside(folderName: string, fileName: string): string {
  return `${encodeURIComponent(folderName)}/${encodeURIComponent(fileName)}`
}
