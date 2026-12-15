import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  autoClosedPair,
  bracketJump,
  couldBePair,
  enclosingPair,
  pairContext,
  pairContextForFile,
  pairRules,
  staysOpen,
  surroundWith
} from '../../src/shared/pairs'

describe('pairContext', () => {
  it('reads a fence’s language, by any of its names, into the set of rules VS Code gives it', () => {
    expect(['js', 'javascript', 'jsx', 'ts', 'TypeScript', 'tsx', 'node', 'mjs'].map(pairContext)).toEqual(Array(8).fill('script'))
    expect(['python', 'py', 'python3'].map(pairContext)).toEqual(['python', 'python', 'python'])
    expect(['bash', 'sh', 'zsh', 'shell'].map(pairContext)).toEqual(Array(4).fill('shell'))
    expect([pairContext('go'), pairContext('rust'), pairContext('rs')]).toEqual(['go', 'rust', 'rust'])
    expect(['java', 'c', 'cpp', 'json', 'yaml', 'something-new'].map(pairContext)).toEqual(Array(6).fill('code'))
  })

  it('reads a fence with no language, or plain text, as text, and markdown as prose', () => {
    expect(['', 'text', 'txt', 'plaintext', 'csv'].map(pairContext)).toEqual(Array(5).fill('text'))
    expect([pairContext('md'), pairContext('markdown')]).toEqual(['prose', 'prose'])
  })

  it('takes the ! that turns a block’s suggestions off, and anything after the name, off first', () => {
    expect(pairContext('!python')).toBe('python')
    expect(pairContext('js {.numberLines}')).toBe('script')
  })
})

describe('pairContextForFile', () => {
  it('reads a file’s extension the same way', () => {
    expect(['a.py', 'b.mjs', 'c.tsx', 'run.sh', 'x.go', 'lib.rs', 'notes.txt', 'data.csv', 'Main.java', 'x.json', 'README.md'].map(pairContextForFile)).toEqual([
      'python', 'script', 'script', 'shell', 'go', 'rust', 'text', 'text', 'code', 'code', 'prose'
    ])
  })

  it('treats a file with no extension as text', () => {
    expect([pairContextForFile('Makefile'), pairContextForFile('.env')]).toEqual(['text', 'text'])
  })
})

describe('pairRules, as VS Code’s language settings give them', () => {
  it('closes brackets but not quotes in prose, and wraps a selection in any of Markdown’s marks', () => {
    const prose = pairRules('prose')
    expect(prose.brackets).toEqual(['(', '[', '{'])
    expect(Object.keys(prose.surround).sort()).toEqual(['"', '$', "'", '(', '*', '<', '[', '_', '`', '{', '~'].sort())
    expect(prose.surround['<']).toBe('>')
    expect(prose.surround['*']).toBe('*')
  })

  it('closes backticks in scripts and shells, and lets a bracket close before `.`, `,` and `=` as well', () => {
    expect(pairRules('script').brackets).toContain('`')
    expect(pairRules('shell').brackets).toContain('`')
    expect(pairRules('python').brackets).not.toContain('`')
    expect(pairRules('script').before).toBe(';:.,=}])>`')
    expect(pairRules('python').before).toBe(';:.,=}])>')
  })

  it('keeps Python’s triple quotes and string prefixes, and Rust’s lifetimes open', () => {
    expect(pairRules('python').brackets).toEqual(expect.arrayContaining(["'''", '"""']))
    expect(pairRules('python').stringPrefixes).toEqual(expect.arrayContaining(['f', 'rb', 'F']))
    expect(pairRules('rust').brackets).not.toContain("'")
  })

  it('wraps a selection in brackets and quotes in every language', () => {
    for (const context of ['script', 'python', 'shell', 'go', 'rust', 'code', 'text'] as const) {
      for (const open of ['(', '[', '{', '"', "'"]) expect(surroundWith(open, pairRules(context))).not.toBeNull()
    }
    expect(surroundWith('*', pairRules('python'))).toBeNull()
    expect(surroundWith('a', pairRules('prose'))).toBeNull()
  })
})

describe('staysOpen', () => {
  it('keeps a single quote or a backtick open in a string or a comment, as VS Code does', () => {
    const script = pairRules('script')
    expect(staysOpen("'", 'comment', script)).toBe(true)
    expect(staysOpen("'", 'string', script)).toBe(true)
    expect(staysOpen('`', 'comment', script)).toBe(true)
    expect(staysOpen("'", null, script)).toBe(false)
  })

  it('still closes a double quote in a comment, and a bracket anywhere', () => {
    expect(staysOpen('"', 'comment', pairRules('python'))).toBe(false)
    expect(staysOpen('"', 'string', pairRules('python'))).toBe(true)
    expect(staysOpen('(', 'string', pairRules('python'))).toBe(false)
  })

  it('keeps a shell’s quotes open only in a string', () => {
    expect(staysOpen("'", 'comment', pairRules('shell'))).toBe(false)
    expect(staysOpen("'", 'string', pairRules('shell'))).toBe(true)
  })
})

describe('autoClosedPair', () => {
  it('recognises what typing an opener put in: the opener and its closer together', () => {
    expect(autoClosedPair('()', pairRules('python'))).toEqual({ open: '(', close: ')' })
    expect(autoClosedPair('""', pairRules('python'))).toEqual({ open: '"', close: '"' })
    expect(autoClosedPair('""""""', pairRules('python'))).toEqual({ open: '"""', close: '"""' })
    expect(autoClosedPair('``', pairRules('script'))).toEqual({ open: '`', close: '`' })
  })

  it('does not take other text, or a pair the context does not close, for one', () => {
    expect(autoClosedPair('(', pairRules('python'))).toBeNull()
    expect(autoClosedPair('ab', pairRules('python'))).toBeNull()
    expect(autoClosedPair('""', pairRules('prose'))).toBeNull()
    expect(autoClosedPair('``', pairRules('python'))).toBeNull()
  })
})

describe('couldBePair', () => {
  it('is any opener typed with its closer, whatever the context closes (decision 654)', () => {
    expect(couldBePair('()')).toBe(true)
    expect(couldBePair('<>')).toBe(true)
    expect(couldBePair('""')).toBe(true)
    expect(couldBePair('""""""')).toBe(true)
  })

  it('is not a letter typed, or text that is no opener and closer, which ask nothing of the parser', () => {
    expect(couldBePair('a')).toBe(false)
    expect(couldBePair('ab')).toBe(false)
    expect(couldBePair('(]')).toBe(false)
    expect(couldBePair('"""')).toBe(false)
    expect(couldBePair('')).toBe(false)
  })
})

describe('couldBePair, for any text and any context', () => {
  it('holds for everything a context takes for a pair', () => {
    const contexts = ['prose', 'text', 'python', 'script', 'rust'] as const
    fc.assert(
      fc.property(fc.string({ maxLength: 6 }), fc.constantFrom(...contexts), (text, context) => {
        if (autoClosedPair(text, pairRules(context))) expect(couldBePair(text)).toBe(true)
      })
    )
  })
})

describe('enclosingPair', () => {
  it('finds the nearest pair of brackets around a position', () => {
    expect(enclosingPair('f(a, [b|], c)'.replace('|', ''), 7)).toEqual({ open: 5, close: 7 })
    expect(enclosingPair('f(a, [b], c)', 9)).toEqual({ open: 1, close: 11 })
    expect(enclosingPair('{ x: (1) }', 2)).toEqual({ open: 0, close: 9 })
  })

  it('has none outside every pair, or when the brackets do not match', () => {
    expect(enclosingPair('a (b) c', 6)).toBeNull()
    expect(enclosingPair('(a]', 1)).toBeNull()
    expect(enclosingPair('(a', 1)).toBeNull()
    expect(enclosingPair('', 0)).toBeNull()
  })

  it('skips brackets the caller says are not code, such as one in a string', () => {
    const text = 'f("(", x)'
    const inString = (i: number): boolean => i >= 2 && i <= 4
    expect(enclosingPair(text, 7, inString)).toEqual({ open: 1, close: 8 })
    expect(enclosingPair(text, 7)).toEqual({ open: 3, close: 8 })
  })
})

describe('bracketJump, as VS Code’s Go to Bracket', () => {
  const at = (marked: string): [string, number] => [marked.replace('|', ''), marked.indexOf('|')]
  const jump = (marked: string): string | null => {
    const [text, pos] = at(marked)
    const to = bracketJump(text, pos)
    return to === null ? null : text.slice(0, to) + '|' + text.slice(to)
  }

  it('goes from just before or after a bracket to just before its match, the one before the caret first', () => {
    expect(jump('f|(a, (b))')).toBe('f(a, (b)|)')
    expect(jump('f(a, (b)|)')).toBe('f(a, |(b))')
    expect(jump('f(a, (b))|')).toBe('f|(a, (b))')
    expect(jump('f(|a)')).toBe('f(a|)')
  })

  it('uses the bracket after the caret when the one before would leave it where it is, as in an empty pair', () => {
    expect(jump('f(|)')).toBe('f|()')
    expect(jump('[(|)]')).toBe('[|()]')
  })

  it('goes to the closing bracket of the pair around it from anywhere inside, and back with a second press', () => {
    expect(jump('f(a, b|c)')).toBe('f(a, bc|)')
    expect(jump('f(a, bc|)')).toBe('f|(a, bc)')
  })

  it('goes to the next bracket when there is no pair around it, and nowhere when there are none', () => {
    expect(jump('x = 1 |+ f(2)')).toBe('x = 1 + f|(2)')
    expect(jump('plain| text')).toBeNull()
    expect(jump('|)')).toBeNull()
  })
})

const balanced: fc.Arbitrary<string> = fc.letrec((tie) => ({
  text: fc.array(fc.oneof({ depthSize: 'small' }, fc.constantFrom('a', ' ', ','), tie('pair')), { maxLength: 4 }).map((parts) => parts.join('')),
  pair: fc.tuple(fc.constantFrom(['(', ')'], ['[', ']'], ['{', '}']), tie('text')).map(([[open, close], inner]) => `${open}${inner}${close}`)
})).text as fc.Arbitrary<string>

describe('brackets, for any balanced text and position', () => {
  it('finds a pair around the position whose brackets match each other, with the position between them', () => {
    fc.assert(
      fc.property(balanced, fc.nat(), (text, n) => {
        const pos = n % (text.length + 1)
        const pair = enclosingPair(text, pos)
        if (pair) {
          expect(pair.open).toBeLessThan(pos)
          expect(pair.close).toBeGreaterThanOrEqual(pos)
          expect('([{'.indexOf(text[pair.open])).toBe(')]}'.indexOf(text[pair.close]))
          expect(enclosingPair(text.slice(pair.open, pair.close + 1), 1)).toEqual({ open: 0, close: pair.close - pair.open })
        }
      })
    )
  })

  it('lands just before a bracket, never where it started, and always moves when a bracket touches the caret', () => {
    fc.assert(
      fc.property(balanced, fc.nat(), (text, n) => {
        const pos = n % (text.length + 1)
        const to = bracketJump(text, pos)
        const touching = '()[]{}'.includes(text[pos] ?? 'x') || '()[]{}'.includes(text[pos - 1] ?? 'x')
        if (touching) expect(to).not.toBeNull()
        if (to === null) return
        expect(to).not.toBe(pos)
        expect('()[]{}').toContain(text[to])
      })
    )
  })
})
