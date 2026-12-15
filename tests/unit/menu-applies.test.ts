import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { appliesInFront, type InFront } from '../../src/renderer/src/lib/menu-applies'

const nothingOpen: InFront = { notesView: true, tab: null }
const aNote: InFront = { notesView: true, tab: 'note' }
const aPdf: InFront = { notesView: true, tab: 'other' }
const aBoardOverANote: InFront = { notesView: false, tab: 'note' }

describe('appliesInFront', () => {
  it('greys what acts on a note when no tab is open', () => {
    const noteItems = ['save', 'export-markdown', 'export-html', 'run-code-block', 'fold-all', 'outline', 'pin-tab']
    noteItems.push('find')
    for (const id of noteItems) {
      expect(appliesInFront(id, nothingOpen), id).toBe(false)
    }
  })

  it('offers all of it with a note in front', () => {
    for (const id of ['save', 'export-markdown', 'export-html', 'run-code-block', 'fold-all', 'outline', 'pin-tab']) {
      expect(appliesInFront(id, aNote), id).toBe(true)
    }
  })

  it('greys a note’s commands with a PDF or a code file in front, but not the tab’s', () => {
    expect(appliesInFront('export-html', aPdf)).toBe(false)
    expect(appliesInFront('save', aPdf)).toBe(false)
    expect(appliesInFront('properties', aPdf)).toBe(false)
    expect(appliesInFront('pin-tab', aPdf)).toBe(true)
    expect(appliesInFront('split', aPdf)).toBe(true)
  })

  it('greys what would act on the note hidden behind a board, the trash or the library', () => {
    expect(appliesInFront('pin-tab', aBoardOverANote)).toBe(false)
    expect(appliesInFront('split', aBoardOverANote)).toBe(false)
    expect(appliesInFront('export-markdown', aBoardOverANote)).toBe(false)
    expect(appliesInFront('fold-all', aBoardOverANote)).toBe(false)
  })

  it('keeps the panels about a note, which bring the notes view forward to show it', () => {
    expect(appliesInFront('outline', aBoardOverANote)).toBe(true)
    expect(appliesInFront('code-inspector', aBoardOverANote)).toBe(true)
  })

  it('leaves alone what needs nothing open: closing a tab closes the window when none is left', () => {
    for (const id of ['close-tab', 'new-note', 'go-to-file', 'go-to-line', 'view-canvas', 'back']) {
      expect(appliesInFront(id, nothingOpen), id).toBe(true)
    }
  })
})

describe('appliesInFront, for any command and window', () => {
  const front = fc.record({ notesView: fc.boolean(), tab: fc.constantFrom('note' as const, 'other' as const, null) })
  const id = fc.constantFrom('save', 'export-pdf', 'pin-tab', 'split-down', 'properties', 'close-tab', 'zen-mode')

  it('offers everything that applies to some tab with a note shown in front', () => {
    fc.assert(fc.property(id, front, (command, anything) => {
      if (appliesInFront(command, anything)) expect(appliesInFront(command, aNote)).toBe(true)
    }))
  })

  it('offers with no tab open only what needs none', () => {
    fc.assert(fc.property(id, fc.boolean(), (command, notesView) => {
      expect(appliesInFront(command, { notesView, tab: null })).toBe(['close-tab', 'zen-mode'].includes(command))
    }))
  })
})
