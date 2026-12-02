import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { retryDelay, saveFailureText } from '../../src/renderer/src/lib/save-failure'

describe('saveFailureText', () => {
  const denied =
    'Stone is not allowed to open “.stone-35578-1796077324860.tmp”. Check the folder\'s permissions, or — on macOS — grant Stone access.'

  it('names the note, not the temporary file the save was written through', () => {
    const text = saveFailureText('Locked/Save.md', denied)
    expect(text).toContain('“Save”')
    expect(text).not.toMatch(/\.stone-|\.tmp/)
    expect(text).toContain('Stone is not allowed to open “Save.md”.')
  })

  it('says that the edits are kept and that Stone keeps trying', () => {
    expect(saveFailureText('Save.md', 'The disk is full.')).toBe(
      'Couldn’t save “Save”. The disk is full. Your edits are kept, and Stone will try again until it can.'
    )
  })

  it('leaves a description without a temporary file as it is', () => {
    expect(saveFailureText('A/B/Note.md', 'Something went wrong.')).toContain('Something went wrong.')
  })
})

describe('retryDelay', () => {
  it('waits two seconds before the first retry, then twice as long each time', () => {
    expect([0, 1, 2, 3].map(retryDelay)).toEqual([2000, 4000, 8000, 16000])
  })

  it('never waits more than thirty seconds, so a folder made writable again is saved soon after', () => {
    expect(retryDelay(4)).toBe(30_000)
    expect(retryDelay(50)).toBe(30_000)
  })
})

describe('save failures, for any note and attempt', () => {
  it('never mention a temporary file, and always name the note', () => {
    const name = fc.stringMatching(/^[A-Za-z0-9 ]{1,12}$/)
    fc.assert(
      fc.property(name, fc.nat(), fc.nat(), (note, a, b) => {
        const text = saveFailureText(`Folder/${note}.md`, `Could not open “.stone-${a}-${b}.tmp” at all.`)
        expect(text).not.toMatch(/\.stone-\d+-\d+\.tmp/)
        expect(text).toContain(`“${note}”`)
      })
    )
  })

  it('wait longer or the same with each attempt, between two and thirty seconds', () => {
    fc.assert(
      fc.property(fc.nat(1000), (attempt) => {
        expect(retryDelay(attempt)).toBeGreaterThanOrEqual(2000)
        expect(retryDelay(attempt)).toBeLessThanOrEqual(30_000)
        expect(retryDelay(attempt + 1)).toBeGreaterThanOrEqual(retryDelay(attempt))
      })
    )
  })
})
