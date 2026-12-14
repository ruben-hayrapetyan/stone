/**
 * What an import says when it is done (PROGRESS.md decision 570, the third audit's import 20). It showed a toast for
 * each of its first three problems and said nothing of the rest, nor how many notes it could not read: an import of
 * seven problems named three, and five unreadable notes were counted nowhere.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { importSummary } from '../../src/shared/import-summary'

const outcome = (imported: number, skipped: number, warnings: string[]) => ({
  imported,
  skipped,
  folder: 'Imported/Markdown',
  warnings
})

describe('what an import says when it is done (third audit, import 20)', () => {
  it('counts the notes it brought in, as a success when nothing went wrong', () => {
    const done = { message: '1 note imported into Imported/Markdown.', kind: 'success' }
    expect(importSummary(outcome(1, 0, []))).toEqual(done)
    expect(importSummary(outcome(12, 0, [])).message).toBe('12 notes imported into Imported/Markdown.')
  })

  it('says how many notes it could not read, names three problems and counts the rest, as an error', () => {
    const warnings = ['Could not copy scan 1.pdf.', 'Could not copy scan 2.pdf.']
    for (let n = 1; n <= 5; n++) warnings.push(`Could not read Locked ${n}.md.`)
    expect(importSummary(outcome(1, 5, warnings))).toEqual({
      message:
        '1 note imported into Imported/Markdown. 5 notes could not be read. ' +
        'Could not copy scan 1.pdf. Could not copy scan 2.pdf. Could not read Locked 1.md. And 4 more problems.',
      kind: 'error'
    })
  })

  it('names each problem when there are three or fewer, and counts one note or one more problem as one', () => {
    expect(importSummary(outcome(0, 1, ['Could not read A.md.'])).message).toBe(
      '0 notes imported into Imported/Markdown. One note could not be read. Could not read A.md.'
    )
    const four = ['One.', 'Two.', 'Three.', 'Four.']
    expect(importSummary(outcome(2, 0, four)).message).toBe(
      '2 notes imported into Imported/Markdown. One. Two. Three. And 1 more problem.'
    )
  })
})

describe('what an import says, for any outcome (third audit, import 20)', () => {
  it('names the first problems in order, and counts every one', () => {
    const warning = fc.stringMatching(/^[A-Z][a-z ]{0,8}\.$/)
    fc.assert(
      fc.property(fc.nat(50), fc.nat(50), fc.array(warning, { maxLength: 9 }), (imported, skipped, warnings) => {
        const { message, kind } = importSummary(outcome(imported, skipped, warnings))
        expect(kind).toBe(warnings.length === 0 && skipped === 0 ? 'success' : 'error')
        expect(message).toContain(warnings.slice(0, 3).join(' '))
        const more = Math.max(0, warnings.length - 3)
        expect(message.includes(' more problem')).toBe(more > 0)
      })
    )
  })
})
