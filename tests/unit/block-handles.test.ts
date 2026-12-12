import fc from 'fast-check'
import { Text } from '@codemirror/state'
import { describe, expect, it } from 'vitest'
import { startsBlock } from '../../src/renderer/src/editor/blocks'
import { factsOf, markedFences } from '../../src/renderer/src/editor/line-facts'
import { closesFence, fenceOpening, type FenceOpening } from '../../src/shared/fences'

/**
 * Which lines get a drag handle. Each line on screen counted the code fences
 * above it from the top of the note, so a keystroke near the end of a long note
 * read it once per line in view (PROGRESS.md decision 128).
 */

const doc = (...lines: string[]): Text => Text.of(lines)
const handles = (text: Text): number[] => Array.from({ length: text.lines }, (_, i) => i + 1).filter((n) => startsBlock(text, n))

/** The check the handles made, kept as the answer they must agree with. */
function oldStartsBlock(text: Text, lineNumber: number): boolean {
  const isBlockStart = (line: string): boolean =>
    /^\s*(?:[-*+]|\d+[.)])\s/.test(line) || /^ {0,3}#{1,6}\s/.test(line) || /^\s*(```|~~~)/.test(line)
  const line = text.line(lineNumber).text
  if (!line.trim()) return false
  // A fence closes on its own mark, at least as long, with nothing after (decision 239).
  let fence: FenceOpening | null = null
  for (let n = 1; n < lineNumber; n++) {
    const above = text.line(n).text
    if (!fence) fence = fenceOpening(above)
    else if (closesFence(above, fence)) fence = null
  }
  if (fence) return false
  if (lineNumber === 1 && line.trim() === '---') return false
  const previous = lineNumber > 1 ? text.line(lineNumber - 1).text : ''
  if (isBlockStart(line)) return true
  if (/^\s*>/.test(line)) return !/^\s*>/.test(previous)
  return !previous.trim() || isBlockStart(previous)
}

describe('startsBlock', () => {
  it('offers a handle on the first line of a paragraph, a heading and each list item', () => {
    expect(handles(doc('# Title', 'first', 'second', '', '- one', '- two', 'after list'))).toEqual([1, 2, 5, 6, 7])
  })

  it('offers one handle for a quote, on its first line', () => {
    expect(handles(doc('> one', '> two', '', 'para'))).toEqual([1, 4])
  })

  it('offers a handle on a code block’s opening line and none inside it', () => {
    expect(handles(doc('```js', 'let a', '', 'let b', '```', 'after'))).toEqual([1, 6])
  })

  it('offers none on a blank line, or on frontmatter’s opening rule', () => {
    expect(handles(doc('---', 'tags: a', '---', '', 'text'))).toEqual([5])
  })

  it('decides from the line and the one above it, not from the whole note above', () => {
    const text = Text.of(Array.from({ length: 1000 }, (_, i) => (i % 50 === 0 ? '```' : `line ${i}`)))
    factsOf(text)
    let reads = 0
    const note = new Proxy(text, {
      get(target, key) {
        if (key === 'line') return (n: number) => (reads++, target.line(n))
        const value = Reflect.get(target, key, target)
        return typeof value === 'function' ? value.bind(target) : value
      }
    })
    // The note's own index answers for the proxy too, and its fences are paired once a version, from the twenty
    // fence lines alone (decision 239).
    factsOf(note)
    reads = 0
    markedFences(note)
    expect(reads).toBe(20)
    reads = 0
    expect(startsBlock(note, 951)).toBe(oldStartsBlock(text, 951))
    expect(reads).toBeLessThanOrEqual(2)
  })
})

describe('startsBlock, for any note', () => {
  const line = fc.constantFrom('```', '~~~', '```js', '$$', '---', '# Head', '  ## Head', '- item', '  1. one', '> quote', 'prose', '', '  indented')

  it('offers the handles the line-by-line check did', () => {
    fc.assert(
      fc.property(fc.array(line, { minLength: 1, maxLength: 40 }), (lines) => {
        const text = Text.of(lines)
        for (let n = 1; n <= text.lines; n++) expect(startsBlock(text, n)).toBe(oldStartsBlock(text, n))
      })
    )
  })
})
