/** What an import brought in and what went wrong, as the import gives it. */
export interface ImportOutcome {
  imported: number
  skipped: number
  folder: string
  warnings: string[]
}

const SHOWN = 3

/**
 * What an import says when it is done, in one message: the notes it brought in, how many it could not read, its first
 * problems by name and a count of the rest, as an error when anything went wrong, as exporting the vault says what it
 * left out (decision 477). It showed a toast for each of its first three problems and nothing more, so an import with
 * five unreadable notes named one of them and counted none (third audit, import 20).
 */
export function importSummary(outcome: ImportOutcome): { message: string; kind: 'success' | 'error' } {
  const { imported, skipped, folder, warnings } = outcome
  const parts = [`${imported} note${imported === 1 ? '' : 's'} imported into ${folder}.`]
  if (skipped > 0) parts.push(`${skipped === 1 ? 'One note' : `${skipped} notes`} could not be read.`)
  parts.push(...warnings.slice(0, SHOWN))
  const more = warnings.length - SHOWN
  if (more > 0) parts.push(`And ${more} more problem${more === 1 ? '' : 's'}.`)
  return { message: parts.join(' '), kind: skipped === 0 && warnings.length === 0 ? 'success' : 'error' }
}
