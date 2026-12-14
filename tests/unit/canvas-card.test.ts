/**
 * A canvas card names a note or any other file of the vault, as Obsidian's canvases hold pictures and PDFs as cards
 * too (PROGRESS.md decision 316). Every card was taken for a note, so a picture's said "This note is no longer in the
 * vault." and would not open.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { fileCard, scrollsFurther } from '../../src/renderer/src/lib/canvas-card'
import { cardNote } from '../../src/shared/canvas-retarget'

describe('a canvas card for a file (decision 316)', () => {
  it('is a note’s for a note, written with or without its .md', () => {
    expect(fileCard('Plan.md')).toEqual({ kind: 'note' })
    expect(fileCard('Notes/Release 1.2')).toEqual({ kind: 'note' })
  })

  it('shows a picture by its address in the vault', () => {
    expect(fileCard('Attachments/pic.png')).toEqual({ kind: 'picture', name: 'pic.png', src: 'stone-file://vault/Attachments/pic.png' })
    expect(fileCard('Media/My photo #1.JPG')).toEqual({
      kind: 'picture',
      name: 'My photo #1.JPG',
      src: 'stone-file://vault/Media/My%20photo%20%231.JPG'
    })
  })

  it('names any other file', () => {
    expect(fileCard('Docs/paper.pdf')).toEqual({ kind: 'file', name: 'paper.pdf' })
    expect(fileCard('song.mp3')).toEqual({ kind: 'file', name: 'song.mp3' })
  })
})

describe('a canvas card for a picture, for any name (decision 316)', () => {
  const name = fc.stringMatching(/^[A-Za-z0-9 #%()&-]{1,12}$/).filter((text) => text.trim() !== '')

  it('addresses the very file', () => {
    fc.assert(
      fc.property(name, fc.constantFrom('png', 'jpg', 'gif', 'webp', 'svg'), (stem, extension) => {
        const file = `Pics/${stem}.${extension}`
        const card = fileCard(file)
        expect(card.kind).toBe('picture')
        if (card.kind === 'picture') expect(decodeURIComponent(card.src.replace('stone-file://vault/', ''))).toBe(file)
      })
    )
  })
})

/**
 * The note a canvas card names, found as a link finds one (PROGRESS.md decision 454). A card named its note by its
 * exact path alone, so one written without its `.md`, which decision 316 counts a note's card, or in another case, as
 * after its folder was renamed by case outside Stone, said "This note is no longer in the vault." beside a link to the
 * same path that opened it.
 */
describe('the note a canvas card names (decision 454)', () => {
  const notes = [{ relPath: 'Trips/Keep.md' }, { relPath: 'Plan.md' }, { relPath: 'Notes/Release 1.2.md' }]

  it('is the note at its path', () => {
    expect(cardNote(notes, 'Trips/Keep.md')).toBe(notes[0])
  })

  it('is found with the path written without its .md', () => {
    expect(cardNote(notes, 'Trips/Keep')).toBe(notes[0])
    expect(cardNote(notes, 'Notes/Release 1.2')).toBe(notes[2])
  })

  it('is found by its path in another case, as a link finds it', () => {
    expect(cardNote(notes, 'trips/keep.md')).toBe(notes[0])
    expect(cardNote(notes, 'TRIPS/Keep')).toBe(notes[0])
    expect(cardNote(notes, 'Plan.MD')).toBe(notes[1])
  })

  it('is the one at the exact path where a disk keeps another in another case', () => {
    const both = [{ relPath: 'a/Plan.md' }, { relPath: 'a/plan.md' }]
    expect(cardNote(both, 'a/plan.md')).toBe(both[1])
    expect(cardNote(both, 'a/Plan.md')).toBe(both[0])
  })

  it('is none for a path no note has', () => {
    expect(cardNote(notes, 'Trips/Gone.md')).toBeUndefined()
    expect(cardNote([], 'Plan.md')).toBeUndefined()
  })
})

describe('the note a canvas card names, for any case of its path', () => {
  it('is the listed note whose path it names', () => {
    const segment = fc.stringMatching(/^[A-Za-z][A-Za-z0-9 ]{0,7}$/)
    const parts = fc.array(segment, { minLength: 1, maxLength: 3 })
    fc.assert(
      fc.property(parts, fc.array(fc.boolean(), { minLength: 1 }), fc.boolean(), (names, flips, md) => {
        const relPath = `${names.join('/')}.md`
        const notes = [{ relPath }]
        const flip = (c: string, i: number): string => (flips[i % flips.length] ? c.toUpperCase() : c.toLowerCase())
        const written = [...relPath].map(flip).join('')
        expect(cardNote(notes, md ? written : written.slice(0, -3))).toBe(notes[0])
      })
    )
  })
})

describe('the wheel over a card’s text (decision 587)', () => {
  const box = (scrollTop: number) => ({ scrollTop, scrollHeight: 280, clientHeight: 80 })

  it('scrolls the text while it has more to show that way', () => {
    expect(scrollsFurther(box(0), 40)).toBe(true)
    expect(scrollsFurther(box(100), -40)).toBe(true)
  })

  it('leaves the board to pan at either end, and for text that fits', () => {
    expect(scrollsFurther(box(0), -40)).toBe(false)
    expect(scrollsFurther(box(200), 40)).toBe(false)
    expect(scrollsFurther({ scrollTop: 0, scrollHeight: 60, clientHeight: 80 }, 40)).toBe(false)
    expect(scrollsFurther(box(100), 0)).toBe(false)
  })
})
