/**
 * A wikilink to a heading or a block reads `Target › Second section` in the editor, as its card and the export call it
 * (PROGRESS.md decision 597, the third audit's editor 23). The editor showed `Target#Second section` as typed;
 * Obsidian's live preview shows `Target > Second section`.
 */
import { describe, expect, it } from 'vitest'
import { linkPartBreaks } from '../../src/shared/sections'

/** The label as the editor shows it, each break drawn as it says. */
const shown = (label: string): string => {
  let text = ''
  let at = 0
  for (const one of linkPartBreaks(label)) {
    text += label.slice(at, one.at) + one.shown
    at = one.at + 1
  }
  return text + label.slice(at)
}

describe('the parts of a wikilink’s label', () => {
  it('are a note and its heading, or a heading under a heading, between ›', () => {
    expect(shown('Target#Second section')).toBe('Target › Second section')
    expect(shown('Target#Part#Detail')).toBe('Target › Part › Detail')
  })

  it('are a note and its block, the block kept by its ^', () => {
    expect(shown('Target#^blk1')).toBe('Target › ^blk1')
  })

  it('are the heading alone for a heading in the note it is in', () => {
    expect(shown('#Second section')).toBe('Second section')
    expect(shown('#^blk1')).toBe('^blk1')
  })

  it('leave out a # that names nothing, at the end or doubled', () => {
    expect(shown('Target#')).toBe('Target')
    expect(shown('Target##Part')).toBe('Target › Part')
  })

  it('are the whole label when it names a note alone', () => {
    expect(linkPartBreaks('Target')).toEqual([])
  })

  it('say where each break is, for the editor to draw it there', () => {
    expect(linkPartBreaks('A#B')).toEqual([{ at: 1, shown: ' › ' }])
    expect(linkPartBreaks('#B')).toEqual([{ at: 0, shown: '' }])
  })
})
