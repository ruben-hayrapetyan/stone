/**
 * A canvas card names a note or any other file of the vault, as Obsidian's canvases hold pictures and PDFs as cards
 * too (PROGRESS.md decision 316). Every card was taken for a note, so a picture's said "This note is no longer in the
 * vault." and would not open.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { fileCard } from '../../src/renderer/src/lib/canvas-card'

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
