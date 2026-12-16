/**
 * Where Diagram writes a Java block's figure in the note as it is when the drawing comes back (decisions 75 and 690):
 * under the block, over the figure it drew last time, never over one the user wrote.
 */
import { Text } from '@codemirror/state'
import { describe, expect, it } from 'vitest'
import { languageFor } from '@shared/code-langs'
import { DIAGRAM_MARK, placeDiagram } from '../../src/renderer/src/editor/diagram-place'
import type { RunnableFence } from '../../src/renderer/src/editor/run-code'

const JAVA = languageFor('java', {})!
const FIGURE = 'box a\n  x = 1'

/** A note as lines, and the Java block in it that starts on `startLine` with `code`. */
function note(lines: string[]): Text {
  return Text.of(lines)
}
function fence(index: number, code: string, startLine: number): RunnableFence {
  const endLine = startLine + code.split('\n').length + 1
  return { index, info: 'java', language: JAVA, code, startLine, endLine, depth: 0 }
}
/** The note's text with the change made. */
function applied(doc: Text, change: { from: number; to: number; insert: string } | undefined): string {
  const text = doc.toString()
  return change ? text.slice(0, change.from) + change.insert + text.slice(change.to) : text
}

describe('placeDiagram', () => {
  it('writes the figure under the block, marked as Diagram’s', () => {
    const doc = note(['# Java', '```java', 'int x = 1;', '```', '', 'End.'])
    const block = fence(0, 'int x = 1;', 2)
    const placed = placeDiagram(doc, [block], block, FIGURE)
    expect(placed.message).toBe('Figure drawn below.')
    expect(applied(doc, placed.change)).toBe(
      `# Java\n\`\`\`java\nint x = 1;\n\`\`\`\n\n\`\`\`boxes\n${DIAGRAM_MARK}\n${FIGURE}\n\`\`\`\n\nEnd.`
    )
  })

  it('draws over the figure it drew last time', () => {
    const doc = note(['```java', 'int x = 2;', '```', '', '```boxes', DIAGRAM_MARK, 'box old', '```', 'End.'])
    const block = fence(0, 'int x = 2;', 1)
    const placed = placeDiagram(doc, [block], block, FIGURE)
    expect(placed.message).toBe('Figure redrawn below.')
    const figure = `\`\`\`boxes\n${DIAGRAM_MARK}\n${FIGURE}\n\`\`\``
    expect(applied(doc, placed.change)).toBe(`\`\`\`java\nint x = 2;\n\`\`\`\n\n${figure}\nEnd.`)
  })

  it('leaves a figure the user wrote, and one never closed, and writes a new one', () => {
    for (const after of [['```boxes', 'box mine', '```'], ['```boxes', DIAGRAM_MARK, 'box open']]) {
      const doc = note(['```java', 'int y;', '```', '', ...after])
      const block = fence(0, 'int y;', 1)
      const placed = placeDiagram(doc, [block], block, FIGURE)
      expect(placed.message).toBe('Figure drawn below.')
      expect(placed.change?.from).toBe(doc.line(3).to)
    }
  })

  it('finds the block again by its code when the note moved it', () => {
    const doc = note(['```java', 'int a;', '```', '```java', 'int b;', '```'])
    const pressed = fence(0, 'int b;', 1)
    const now = [fence(0, 'int a;', 1), fence(1, 'int b;', 4)]
    expect(placeDiagram(doc, now, pressed, FIGURE).change?.from).toBe(doc.line(6).to)
  })

  it('writes nothing for a block whose code changed while it was drawn', () => {
    const doc = note(['```java', 'int c = 3;', '```'])
    const pressed = fence(0, 'int c = 2;', 1)
    const placed = placeDiagram(doc, [fence(0, 'int c = 3;', 1)], pressed, FIGURE)
    expect(placed).toEqual({ message: 'The block changed while it was running, so the figure was not written.' })
  })
})
