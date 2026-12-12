/**
 * Following a link to a picture, a sound, a film, a PDF or a canvas never makes a note named after it, as it did:
 * `[[paper.pdf]]` made a note called "paper.pdf" (PROGRESS.md decision 323). A name a note may have, `Node.js`, still
 * makes the note.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { fileNotNote } from '../../src/shared/attachments'

describe('what following a link to a file says instead of making a note (decision 323)', () => {
  it('names a file and how to see it', () => {
    expect(fileNotNote('paper.pdf')).toBe('"paper.pdf" is a file, not a note: embed it as ![[paper.pdf]] to see it.')
    expect(fileNotNote('Attachments/pic.PNG')).toBe(
      '"pic.PNG" is a file, not a note: embed it as ![[Attachments/pic.PNG]] to see it.'
    )
    expect(fileNotNote('song.mp3')).toContain('"song.mp3" is a file')
    expect(fileNotNote('clip.mov')).toContain('"clip.mov" is a file')
  })

  it('names a canvas and where it opens', () => {
    expect(fileNotNote('Boards/Plan.canvas')).toBe('"Plan.canvas" is a canvas, not a note: open it from the canvas view.')
  })

  it('is nothing for a name a note may have', () => {
    for (const name of ['Plan', 'Plan.md', 'Release 1.2', 'Node.js', 'Dr. Who', 'report.docx']) {
      expect(fileNotNote(name)).toBeNull()
    }
  })
})

describe('what following a link to a file says, for any name (decision 323)', () => {
  const stem = fc.stringMatching(/^[A-Za-z0-9 ()-]{1,12}$/).filter((text) => text.trim() !== '')

  it('is said of every picture and PDF, and of no plain name', () => {
    fc.assert(
      fc.property(stem, fc.constantFrom('png', 'jpg', 'pdf', 'mp3', 'mp4'), (name, extension) => {
        expect(fileNotNote(`${name}.${extension}`)).toContain(`"${name}.${extension}" is a file, not a note`)
        expect(fileNotNote(name)).toBeNull()
      })
    )
  })
})
