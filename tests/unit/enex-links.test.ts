/**
 * An Evernote note's links to the export's other notes lead to them (PROGRESS.md decision 350). Evernote writes such
 * a link as `evernote:///view/...`, or `https://www.evernote.com/shard/s1/nl/...` from its web app, an address that
 * leads nowhere outside Evernote. An export does not carry a note's own address, so the link's text, the linked
 * note's title, is what finds it.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { evernoteNoteLinks, notePlacesByTitle } from '../../src/main/enex-links'

const notes = new Map([
  ['packing list', 'Imported/Packing list'],
  ['trip', 'Imported/Trip']
])
const guid = '0d0e0f10-1112-1314-1516-171819202122'

describe('an Evernote note’s links to other notes (decision 350)', () => {
  it('lead by path to the note of that title, from the app’s address or the web app’s', () => {
    const body = `Pack from [Packing list](evernote:///view/123/s1/${guid}/${guid}/) for the ` +
      `[trip](https://www.evernote.com/shard/s1/nl/123/${guid}/).`
    expect(evernoteNoteLinks(body, notes)).toBe(
      'Pack from [[Imported/Packing list|Packing list]] for the [[Imported/Trip|trip]].'
    )
  })

  it('stay as they were when no note has that title, and any other link too', () => {
    const body = `[Gone](evernote:///view/123/s1/${guid}/${guid}/) [Site](https://example.org/) [Packing list](list.md)`
    expect(evernoteNoteLinks(body, notes)).toBe(body)
  })
})

describe('where each note of an Evernote export goes, by its title (decision 350)', () => {
  it('is the destination and the title as a file name, the first note of a title keeping it', () => {
    const names = ['Trip', 'Plans 2026', 'trip 2']
    expect(notePlacesByTitle(['Trip', 'Plans: 2026', 'trip'], names, '/Imported/Evernote/')).toEqual(
      new Map([
        ['trip', 'Imported/Evernote/Trip'],
        ['plans: 2026', 'Imported/Evernote/Plans 2026']
      ])
    )
  })

  it('is the title alone when the destination is the vault’s root', () => {
    expect(notePlacesByTitle(['Trip'], ['Trip'], '')).toEqual(new Map([['trip', 'Trip']]))
  })

  it('is the name the note is written under, where its title is taken (decision 417)', () => {
    expect(notePlacesByTitle(['Ideas'], ['Ideas 2'], 'Imported')).toEqual(new Map([['ideas', 'Imported/Ideas 2']]))
  })
})

describe('an Evernote note’s links, for any title (decision 350)', () => {
  it('lead to the note of that title', () => {
    const title = fc.stringMatching(/^[A-Za-z0-9][A-Za-z0-9 ]{0,10}[A-Za-z0-9]$/)
    fc.assert(
      fc.property(title, (name) => {
        const placed = new Map([[name.toLowerCase(), `Imported/${name}`]])
        const link = `[${name}](evernote:///view/1/s1/${guid}/${guid}/)`
        expect(evernoteNoteLinks(link, placed)).toBe(`[[Imported/${name}|${name}]]`)
      })
    )
  })
})
