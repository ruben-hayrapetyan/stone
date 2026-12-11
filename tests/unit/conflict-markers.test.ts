import { markdownLanguage } from '@codemirror/lang-markdown'
import { describe, expect, it } from 'vitest'
import { conflictMarkers } from '../../src/renderer/src/editor/conflict-markers'

const parser = markdownLanguage.parser.configure([conflictMarkers, { remove: ['SetextHeading'] }])

/** Each block the note parses into, by name and text, top level and inside quotes and lists. */
function blocks(text: string): string[] {
  const found: string[] = []
  parser.parse(text).iterate({
    enter: (node) => {
      if (['ConflictMarker', 'Paragraph', 'Blockquote', 'BulletList'].includes(node.name)) {
        found.push(`${node.name}: ${text.slice(node.from, node.to)}`)
      }
      return node.name !== 'Paragraph' && node.name !== 'ConflictMarker'
    }
  })
  return found
}

describe('Git’s conflict lines in a note (decision 172)', () => {
  it('parse as blocks of their own, not a quote, nor lines of the paragraph above', () => {
    expect(blocks('Before.\n\n<<<<<<< HEAD\nOur line.\n=======\nTheir line.\n>>>>>>> origin/main\n\nAfter.\n')).toEqual([
      'Paragraph: Before.',
      'ConflictMarker: <<<<<<< HEAD',
      'Paragraph: Our line.',
      'ConflictMarker: =======',
      'Paragraph: Their line.',
      'ConflictMarker: >>>>>>> origin/main',
      'Paragraph: After.'
    ])
  })

  it('end a list before them', () => {
    expect(blocks('- one\n<<<<<<< HEAD\n- two\n')).toEqual([
      'BulletList: - one',
      'Paragraph: one',
      'ConflictMarker: <<<<<<< HEAD',
      'BulletList: - two',
      'Paragraph: two'
    ])
  })

  it('leave a quote with eight marks a quote', () => {
    const found = blocks('>>>>>>>> eight\n')
    expect(found[0]).toBe('Blockquote: >>>>>>>> eight')
    expect(found.some((block) => block.startsWith('ConflictMarker'))).toBe(false)
  })

  it('are Git’s only at the start of a line, not inside a quote', () => {
    expect(blocks('> <<<<<<< HEAD\n').some((block) => block.startsWith('ConflictMarker'))).toBe(false)
  })
})
