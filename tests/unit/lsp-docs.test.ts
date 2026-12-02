import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { completionType, diagnosticSeverity, hoverText, serverCommand, serverLanguageAt, signatureParts, virtualText } from '../../src/shared/lsp-docs'

const NOTE = ['# Title', '', '```py', 'def greet():', '    return 1', '```', '', 'prose with greet', '', '```js', 'let a = 1', '```', '', '```python', 'greet()', '```'].join('\n')

describe('virtualText', () => {
  it('keeps the lines of the language’s blocks where they are and blanks the rest', () => {
    expect(virtualText(NOTE, 'python').split('\n')).toEqual(['', '', '', 'def greet():', '    return 1', '', '', '', '', '', '', '', '', '', 'greet()', ''])
  })

  it('keeps each language to its own blocks', () => {
    expect(virtualText(NOTE, 'javascript').split('\n').filter(Boolean)).toEqual(['let a = 1'])
  })

  it('is all blank for a language with no blocks', () => {
    expect(virtualText(NOTE, 'rust')).toBe('\n'.repeat(15))
  })
})

describe('serverLanguageAt', () => {
  it('names the language of the block at a line, by any of its names', () => {
    const lines = NOTE.split('\n')
    expect(serverLanguageAt(lines, 3)).toBe('python')
    expect(serverLanguageAt(lines, 10)).toBe('javascript')
    expect(serverLanguageAt(lines, 14)).toBe('python')
  })

  it('has none in prose, or in a block of a language with no runner', () => {
    expect(serverLanguageAt(NOTE.split('\n'), 7)).toBeNull()
    expect(serverLanguageAt(['```mermaid', 'graph', '```'], 1)).toBeNull()
  })
})

describe('serverCommand', () => {
  it('takes the command set for the language, or the usual server for it', () => {
    expect(serverCommand('python', { python: 'pylsp' })).toBe('pylsp')
    expect(serverCommand('python', {})).toBe('pyright-langserver --stdio')
    expect(serverCommand('typescript', { python: 'x' })).toBe('typescript-language-server --stdio')
    expect(serverCommand('python', { python: '  ' })).toBe('pyright-langserver --stdio')
  })

  it('has none for a language with no usual server and none set', () => {
    expect(serverCommand('bash', {})).toBeNull()
    expect(serverCommand('bash', { bash: 'bash-language-server start' })).toBe('bash-language-server start')
  })
})

describe('replies from a server', () => {
  it('give a completion’s kind as the editor’s type', () => {
    expect(completionType(3)).toBe('function')
    expect(completionType(2)).toBe('method')
    expect(completionType(6)).toBe('variable')
    expect(completionType(7)).toBe('class')
    expect(completionType(14)).toBe('keyword')
    expect(completionType(undefined)).toBe('text')
    expect(completionType(99)).toBe('text')
  })

  it('give a hover as plain text, whichever of the protocol’s shapes it came in', () => {
    expect(hoverText({ contents: { kind: 'markdown', value: '**f** hi' } })).toBe('**f** hi')
    expect(hoverText({ contents: 'plain' })).toBe('plain')
    expect(hoverText({ contents: { language: 'python', value: 'def f()' } })).toBe('def f()')
    expect(hoverText({ contents: ['a', { language: 'py', value: 'b' }] })).toBe('a\n\nb')
    expect(hoverText({ contents: [] })).toBeNull()
    expect(hoverText(null)).toBeNull()
  })

  it('give a diagnostic’s severity in words, an unmarked one as an error', () => {
    expect([1, 2, 3, 4, undefined].map(diagnosticSeverity)).toEqual(['error', 'warning', 'info', 'info', 'error'])
  })

  it('split a signature around its active parameter', () => {
    const help = { signatures: [{ label: 'greet(name: str, times: int)', parameters: [{ label: 'name: str' }, { label: 'times: int' }] }], activeParameter: 1 }
    expect(signatureParts(help)).toEqual({ before: 'greet(name: str, ', active: 'times: int', after: ')' })
    const byOffsets = { signatures: [{ label: 'f(a, b)', parameters: [{ label: [2, 3] }, { label: [5, 6] }], activeParameter: 0 }] }
    expect(signatureParts(byOffsets)).toEqual({ before: 'f(', active: 'a', after: ', b)' })
    expect(signatureParts({ signatures: [{ label: 'g()' }] })).toEqual({ before: 'g()', active: '', after: '' })
    const second = { signatures: [{ label: 'h()' }, { label: 'h(x)', parameters: [{ label: 'x' }] }], activeSignature: 1 }
    expect(signatureParts(second)).toEqual({ before: 'h(', active: 'x', after: ')' })
    expect(signatureParts({ ...second, activeSignature: 9 })).toEqual({ before: 'h()', active: '', after: '' })
    const unmatched = { signatures: [{ label: 'k(a)', parameters: [{ label: 'zzz' }] }] }
    expect(signatureParts(unmatched)).toEqual({ before: 'k(a)', active: '', after: '' })
    expect(signatureParts({ signatures: [] })).toBeNull()
    expect(signatureParts(null)).toBeNull()
  })
})

describe('virtualText, for any note', () => {
  it('has as many lines as the note, each either blank or the note’s own', () => {
    const line = fc.constantFrom('```py', '```', 'x = 1', 'prose', '', '```js')
    fc.assert(
      fc.property(fc.array(line, { minLength: 1, maxLength: 20 }), (lines) => {
        const note = lines.join('\n')
        const out = virtualText(note, 'python').split('\n')
        expect(out).toHaveLength(lines.length)
        out.forEach((text, i) => {
          expect(text === '' || text === lines[i]).toBe(true)
        })
      })
    )
  })
})
