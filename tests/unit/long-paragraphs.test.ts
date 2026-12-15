import { parser } from '@lezer/markdown'
import { describe, expect, it } from 'vitest'
import { LONGEST_PARAGRAPH, longParagraphs } from '../../src/renderer/src/editor/long-paragraphs'

const parse = (text: string) => parser.configure([longParagraphs]).parse(text)

function paragraphs(text: string): { from: number; to: number }[] {
  const found: { from: number; to: number }[] = []
  parse(text).iterate({
    enter: (node) => {
      if (node.name === 'Paragraph') found.push({ from: node.from, to: node.to })
    }
  })
  return found
}

const lines = (n: number): string =>
  Array.from({ length: n }, (_, i) => `Line ${i + 1} of a log that runs on.`).join('\n')

describe('longParagraphs (decision 654)', () => {
  it('reads lines with no blank line between them as paragraphs no longer than it allows', () => {
    const text = lines(5000)
    const found = paragraphs(text)
    expect(found.length).toBeGreaterThan(1)
    expect(found.every(({ from, to }) => to - from <= LONGEST_PARAGRAPH + 200)).toBe(true)
    expect(found[0].from).toBe(0)
    expect(found[found.length - 1].to).toBe(text.length)
  })

  it('cuts only between lines, so every line is whole in one paragraph', () => {
    const text = lines(5000)
    for (const { from, to } of paragraphs(text)) {
      expect(from === 0 || text[from - 1] === '\n').toBe(true)
      expect(to === text.length || text[to] === '\n').toBe(true)
    }
  })

  it('leaves a paragraph of ordinary length whole', () => {
    expect(paragraphs(`${lines(40)}\n\n${lines(3)}`)).toHaveLength(2)
  })

  it('still reads the emphasis inside a cut paragraph', () => {
    const text = `${lines(600)}\nSome *stressed* words.\n${lines(10)}`
    const names: string[] = []
    parse(text).iterate({ enter: (node) => void names.push(node.name) })
    expect(names).toContain('Emphasis')
  })
})
