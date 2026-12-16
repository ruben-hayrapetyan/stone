import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { listedOnce, withBinding } from '../../src/renderer/src/lib/binding-list'

/**
 * A command's shortcuts as Settings edits them (PROGRESS.md decision 679). Adding ⌘P to Go to a file, which had it,
 * listed it twice, and removing either chip removed both.
 */
describe('withBinding', () => {
  it('adds a key the command does not have, after the others', () => {
    expect(withBinding(['Mod+P'], 'F2')).toEqual(['Mod+P', 'F2'])
  })

  it('leaves the list as it is for a key the command already has', () => {
    expect(withBinding(['Mod+P', 'F2'], 'Mod+P')).toEqual(['Mod+P', 'F2'])
  })
})

describe('listedOnce', () => {
  it('lists a key a settings file holds twice once, where it first stands', () => {
    expect(listedOnce(['Mod+P', 'F2', 'Mod+P'])).toEqual(['Mod+P', 'F2'])
  })
})

describe('a command’s shortcuts, for any keys added', () => {
  it('never holds a key twice, and holds every key added', () => {
    const key = fc.constantFrom('Mod+P', 'F2', 'Mod+K Mod+P', 'Shift+F2')
    fc.assert(
      fc.property(fc.array(key), (added) => {
        const keys = added.reduce(withBinding, [] as string[])
        expect(new Set(keys).size).toBe(keys.length)
        expect(new Set(keys)).toEqual(new Set(added))
      })
    )
  })
})
