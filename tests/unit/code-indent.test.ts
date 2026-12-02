import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { EditorState } from '@codemirror/state'
import { getIndentUnit } from '@codemirror/language'
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { languages } from '@codemirror/language-data'
import { indentUnitFor } from '../../src/renderer/src/lib/code-indent'
import { codeBlockIndent } from '../../src/renderer/src/editor/code-indent'

describe('indentUnitFor', () => {
  it('takes the width the block already indents by', () => {
    expect(indentUnitFor(['def greet(name):', '    print(name)'], 'python')).toBe('    ')
    expect(indentUnitFor(['function f() {', '  return 1', '}'], 'js')).toBe('  ')
  })

  it('takes the step between indents, not the deepest one', () => {
    expect(indentUnitFor(['if a:', '    if b:', '        pass'], 'python')).toBe('    ')
    expect(indentUnitFor(['a:', '  b:', '    c: 1'], 'yaml')).toBe('  ')
  })

  it('keeps tabs for a block indented with tabs', () => {
    expect(indentUnitFor(['func main() {', '\tfmt.Println(1)', '}'], 'go')).toBe('\t')
  })

  it('uses the language’s usual width when nothing is indented yet: four, or two for the web’s languages', () => {
    expect(indentUnitFor(['def fresh():'], 'python')).toBe('    ')
    expect(indentUnitFor([], 'java')).toBe('    ')
    expect(indentUnitFor(['const a = 1'], 'javascript')).toBe('  ')
    expect(indentUnitFor([], 'TypeScript')).toBe('  ')
    expect(indentUnitFor([], 'json')).toBe('  ')
  })

  it('ignores blank lines and a one-space ragged indent that is not a width anyone indents by', () => {
    expect(indentUnitFor(['a', '', '   ', ' b'], 'python')).toBe('    ')
  })

  it('keeps an eight-space indent but no wider', () => {
    expect(indentUnitFor(['x', '        y'], 'c')).toBe('        ')
    expect(indentUnitFor(['x', '            y'], 'c')).toBe('    ')
  })
})

describe('indentUnitFor, for any block', () => {
  it('gives tabs, or between two and eight spaces', () => {
    const line = fc.tuple(fc.constantFrom('', ' ', '  ', '    ', '\t', '      '), fc.constantFrom('x', '', 'y = 1'))
    fc.assert(
      fc.property(fc.array(line.map(([indent, body]) => indent + body), { maxLength: 8 }), fc.constantFrom('python', 'js', 'go', ''), (lines, lang) => {
        const unit = indentUnitFor(lines, lang)
        expect(unit === '\t' || /^ {2,8}$/.test(unit)).toBe(true)
      })
    )
  })

  it('divides every space indent in a block that uses one width', () => {
    fc.assert(
      fc.property(fc.constantFrom(2, 4), fc.array(fc.nat(3), { minLength: 1, maxLength: 6 }), (width, depths) => {
        const lines = ['top', ...depths.map((d) => `${' '.repeat(width * d)}line`)]
        const unit = indentUnitFor(lines, 'python')
        // Lines only two levels deep look like a wider step, so only the dividing is certain.
        for (const d of depths) expect((width * d) % unit.length).toBe(0)
        if (depths.includes(1)) expect(unit).toBe(' '.repeat(width))
      })
    )
  })
})

describe('codeBlockIndent, in an editor that starts with the caret in a block', () => {
  const stateAt = (doc: string, caret: number): EditorState =>
    EditorState.create({ doc, selection: { anchor: caret }, extensions: [markdown({ base: markdownLanguage, codeLanguages: languages }), codeBlockIndent()] })

  it('takes the block’s own width before anything has been parsed', () => {
    for (const doc of ['```python\ndef f():\n    x\n```\n', 'Text\n\n```python\ndef f():\n    x\n```\n']) {
      expect(getIndentUnit(stateAt(doc, doc.indexOf('    x') + 4))).toBe(4)
    }
  })

  it('takes the prose width outside a block, and after one', () => {
    const doc = 'Text\n\n```js\nif (a) {\n  b\n}\n```\nafter\n'
    expect(getIndentUnit(stateAt(doc, 1))).toBe(2)
    expect(getIndentUnit(stateAt(doc, doc.indexOf('after')))).toBe(2)
    expect(getIndentUnit(stateAt(doc, doc.indexOf('b')))).toBe(2)
  })
})
