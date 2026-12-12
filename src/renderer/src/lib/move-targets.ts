import { folderNameProblem } from './note-name'
import { compareNames } from '@shared/name-order'

/**
 * "Move to…" as a prompt that narrows as you type (decision 119), in place of
 * a submenu of every folder in the vault, the note's own included, which had
 * no search and could not make a folder.
 */

export const VAULT_ROOT = 'Vault root'

function folderOf(relPath: string): string {
  return relPath.includes('/') ? relPath.slice(0, relPath.lastIndexOf('/')) : ''
}

/**
 * The folders a note can move to: the vault root first, then the rest by name, never its own.
 * With no one note in mind (several are moving at once), every folder is offered.
 */
export function moveChoices(folders: string[], relPath: string | null): string[] {
  const here = relPath === null ? null : folderOf(relPath)
  const others = folders.filter((folder) => folder !== here).sort(compareNames)
  return here === '' ? others : [VAULT_ROOT, ...others]
}

/** The folder an answer names, a new one included, or why it can't be one; null when nothing was chosen. */
export function moveTarget(answer: string | null): { folder: string } | { error: string } | null {
  const typed = (answer ?? '').trim()
  if (typed === '') return null
  if (typed === VAULT_ROOT || typed === '/') return { folder: '' }
  const parts = typed.replace(/^\/+|\/+$/g, '').split('/')
  for (const part of parts) {
    const problem = folderNameProblem(part, [])
    if (problem) return { error: problem }
  }
  return { folder: parts.map((part) => part.trim().replace(/\s+/g, ' ')).join('/') }
}
