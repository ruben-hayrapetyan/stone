import { describe, expect, it } from 'vitest'
import { read } from '../../src/renderer/src/lib/note-text'

describe('what is read from a whole note off the page (decision 658)', () => {
  it('counts its words', () => {
    expect(read('words', 'One two\n\nthree')).toBe(3)
  })

  it('finds its headings, each with its line from 0', () => {
    expect(read('headings', 'Intro\n# Title\ntext\n## Part\n')).toEqual([
      { level: 1, text: 'Title', line: 1 },
      { level: 2, text: 'Part', line: 3 }
    ])
  })
})
