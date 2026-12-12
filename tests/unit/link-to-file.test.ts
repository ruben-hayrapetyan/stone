/**
 * Following a link to a picture, a sound, a film, a PDF or a canvas never makes a note named after it, as it did:
 * `[[paper.pdf]]` made a note called "paper.pdf" (PROGRESS.md decision 323). A name a note may have, `Node.js`, still
 * makes the note.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { fileNotNote } from '../../src/shared/attachments'

describe('what following a link to a file says instead of making a note (decision 323)', () => {
  it('is nothing for a picture, a sound, a film or a PDF, which a link opens (decision 371)', () => {
    const opened = ['paper.pdf', 'Attachments/pic.PNG', 'song.mp3', 'clip.mov']
    expect(opened.map((name) => fileNotNote(name))).toEqual([null, null, null, null])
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

  it('is said of every canvas, and of no plain name', () => {
    fc.assert(
      fc.property(stem, (name) => {
        const said = `"${name}.canvas" is a canvas, not a note: open it from the canvas view.`
        expect(fileNotNote(`Boards/${name}.canvas`)).toBe(said)
        expect(fileNotNote(name)).toBeNull()
      })
    )
  })
})
