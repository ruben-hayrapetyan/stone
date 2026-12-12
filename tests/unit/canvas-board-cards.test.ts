/**
 * A canvas card for another canvas is that canvas's, so the canvas view can open it, as Obsidian's canvases hold one
 * another as cards (PROGRESS.md decision 321). It was taken for any other file and handed to the system's app on a
 * double-click, which is Obsidian or nothing.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { fileCard } from '../../src/renderer/src/lib/canvas-card'

describe('a canvas card for another canvas (decision 321)', () => {
  it('is a canvas’s, named by its file', () => {
    expect(fileCard('Boards/Roadmap.canvas')).toEqual({ kind: 'canvas', name: 'Roadmap.canvas' })
    expect(fileCard('Old.CANVAS')).toEqual({ kind: 'canvas', name: 'Old.CANVAS' })
  })

  it('is a note’s for a note named after a canvas', () => {
    expect(fileCard('On the canvas.md')).toEqual({ kind: 'note' })
  })
})

describe('a canvas card for another canvas, for any name (decision 321)', () => {
  const stem = fc.stringMatching(/^[A-Za-z0-9 ().&-]{1,12}$/).filter((text) => text.trim() !== '')

  it('is a canvas’s named by its file', () => {
    fc.assert(
      fc.property(stem, (name) => {
        expect(fileCard(`Boards/${name}.canvas`)).toEqual({ kind: 'canvas', name: `${name}.canvas` })
      })
    )
  })
})
