import type { MarkdownConfig } from '@lezer/markdown'

/** The most characters of a paragraph read as one before the next line starts another. */
export const LONGEST_PARAGRAPH = 8000

/**
 * Lines with no blank line between them are one paragraph, and a pasted log or transcript is a paragraph of thousands
 * of lines. The parser reads a changed paragraph again whole, so each keystroke in one cost time in proportion to it:
 * 136 ms at 5,000 lines, 1.5 s at 60,000 (decision 654). Past this many characters the editor reads the next line as
 * a new paragraph. Every line is still drawn as the line it is; only something spanning that line break, an emphasis
 * or a link begun on one line and closed on the next, is read as text there. Exports parse the note on their own.
 */
export const longParagraphs: MarkdownConfig = {
  parseBlock: [{ name: 'LongParagraph', endLeaf: (_cx, _line, leaf) => leaf.content.length > LONGEST_PARAGRAPH }]
}
