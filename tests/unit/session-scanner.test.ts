import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { scanner, type Scanner } from '../../src/shared/session-scanner'

const NONCE = 'STONE-7f3a'

/** Feeds the chunks to a reader and gives back what it passed on, how the block ended, and how often it asked. */
function read(chunks: string[]): { printed: string; pieces: string[]; ended: (string | null)[]; asked: number } {
  const pieces: string[] = []
  const ended: (string | null)[] = []
  let asked = 0
  const feed = scanner(NONCE, (text) => pieces.push(text), (status) => ended.push(status), () => (asked += 1))
  for (const chunk of chunks) feed(chunk)
  return { printed: pieces.join(''), pieces, ended, asked }
}

describe('scanner', () => {
  it('passes on what a block printed, and the status on its marker', () => {
    expect(read(['now\n', `\n${NONCE} 0\n`])).toMatchObject({ printed: 'now\n', ended: ['0'] })
  })

  it('reads a marker with no status, as the error stream’s', () => {
    expect(read([`oops\n\n${NONCE}\n`])).toMatchObject({ printed: 'oops\n', ended: [null] })
  })

  it('drops the newline in front of the marker when it comes in a chunk of its own, as bash’s line buffering sends it (decision 163)', () => {
    expect(read(['now\n', '\n', `${NONCE} 0\n`])).toMatchObject({ printed: 'now\n', ended: ['0'] })
    expect(read(['no newline', '\n', `${NONCE} 0\n`])).toMatchObject({ printed: 'no newline', ended: ['0'] })
  })

  it('keeps a block’s own blank lines', () => {
    expect(read(['a\n\n', '\n', `${NONCE} 0\n`]).printed).toBe('a\n\n')
  })

  it('shows a partial line at once, but holds back one that could be the start of the marker', () => {
    expect(read(['50%']).pieces).toEqual(['50%'])
    expect(read([NONCE.slice(0, 4)]).pieces).toEqual([])
    expect(read([NONCE.slice(0, 4), 'x\n', `\n${NONCE} 0\n`]).printed).toBe(`${NONCE.slice(0, 4)}x\n`)
  })

  it('says when the block asks for a line, dropping the newline in front of the ask', () => {
    expect(read(['Name? ', '\n', `${NONCE}:INPUT\n`])).toMatchObject({ printed: 'Name? ', asked: 1, ended: [] })
    expect(read([`Name?\n\n${NONCE}:INPUT\n`])).toMatchObject({ printed: 'Name?\n', asked: 1 })
  })

  it('passes over an ask when nothing listens for one, as while a session starts', () => {
    const pieces: string[] = []
    const feed = scanner(NONCE, (text) => pieces.push(text), () => {})
    feed(`ready\n\n${NONCE}:INPUT\n\n${NONCE}:LISTEN\n`)
    expect(pieces).toEqual(['ready\n'])
  })

  it('says when a shell block has opened its input, keeping that line out of what it printed (decision 516)', () => {
    const pieces: string[] = []
    let listened = 0
    const feed = scanner(NONCE, (text) => pieces.push(text), () => {}, () => {}, () => (listened += 1))
    feed(`\n${NONCE}:LISTEN\nHello, Ann\n`)
    feed(`\n${NONCE} 0\n`)
    expect([pieces.join(''), listened]).toEqual(['Hello, Ann\n', 1])
  })
})

describe('a scanner reading a jshell session, whose blocks start with an anchor (decision 649)', () => {
  function anchored(chunks: string[]): { printed: string; anchors: number[] } {
    const pieces: string[] = []
    const anchors: number[] = []
    const feed = scanner(NONCE, (text) => pieces.push(text), () => {}, undefined, undefined, (id) => anchors.push(id))
    for (const chunk of chunks) feed(chunk)
    return { printed: pieces.join(''), anchors }
  }

  it('takes the anchor out of what the block printed, and says which snippet it was', () => {
    const block = `$12 ==> "${NONCE}:SNIPPET"\nhello\n\n${NONCE} \n`
    expect(anchored([block])).toEqual({ printed: 'hello\n', anchors: [12] })
  })

  it('holds back a partial line that could be the anchor until the line shows whether it is', () => {
    expect(anchored(['$1', `2 ==> "${NONCE}:SNIPPET"\nhi\n`])).toEqual({ printed: 'hi', anchors: [12] })
    expect(anchored(['$1', '2 ==> 3\n'])).toEqual({ printed: '$12 ==> 3', anchors: [] })
  })

  it('shows such a partial line at once in a session that writes no anchor', () => {
    const pieces: string[] = []
    scanner(NONCE, (text) => pieces.push(text), () => {})('$1')
    expect(pieces).toEqual(['$1'])
  })
})

describe('a scanner settled, as input is typed or the error stream speaks (third audit, files-search 11)', () => {
  const settled = (chunks: string[], settleAfter: number): string[] => {
    const pieces: string[] = []
    const feed = scanner(NONCE, (text) => pieces.push(text), () => {})
    chunks.forEach((chunk, i) => {
      feed(chunk)
      if (i === settleAfter) feed.settle()
    })
    return pieces
  }

  it('passes on the newline it held at once, so what is shown next starts a line of its own', () => {
    expect(settled(['line 3\n', 'alpha\n', `\n${NONCE} 0\n`], 0)).toEqual(['line 3', '\n', 'alpha', '\n'])
  })

  it('passes on nothing when it holds nothing', () => {
    expect(settled(['a prompt: ', `\n${NONCE} 0\n`], 0)).toEqual(['a prompt: '])
  })

  it('passes on the newline once, however often it is settled', () => {
    const pieces: string[] = []
    const feed = scanner(NONCE, (text) => pieces.push(text), () => {})
    feed('tick 5\n')
    feed.settle()
    feed.settle()
    expect(pieces).toEqual(['tick 5', '\n'])
  })
})

describe('scanner, for any output and any way it is split into chunks', () => {
  const line = fc.string({ maxLength: 12 }).filter((text) => !text.includes('\n') && !text.includes(NONCE.slice(0, 3)))
  const output = fc.tuple(fc.array(line, { maxLength: 6 }), fc.boolean()).map(([lines, endsLine]) => lines.join('\n') + (endsLine && lines.length ? '\n' : ''))

  it('passes on exactly what the block printed, and ends it once', () => {
    fc.assert(
      fc.property(output, fc.array(fc.nat(), { maxLength: 8 }), (printed, cuts) => {
        const stream = `${printed}\n${NONCE} 0\n`
        const at = [...new Set(cuts.map((cut) => cut % (stream.length + 1)))].sort((a, b) => a - b)
        const chunks = [0, ...at].map((from, i, all) => stream.slice(from, all[i + 1] ?? stream.length)).filter(Boolean)
        const result = read(chunks)
        expect(result.printed).toBe(printed)
        expect(result.ended).toEqual(['0'])
      })
    )
  })
})

describe('a scanner settled, for any output and any moment it is settled (third audit, files-search 11)', () => {
  const line = fc.string({ maxLength: 12 }).filter((text) => !text.includes('\n') && !text.includes(NONCE.slice(0, 3)))

  it('passes on what the block printed, and at most one newline more, at its end', () => {
    fc.assert(
      fc.property(fc.array(line, { minLength: 1, maxLength: 6 }), fc.nat(), (lines, moment) => {
        const chunks = [...lines.map((text) => `${text}\n`), `\n${NONCE} 0\n`]
        const pieces: string[] = []
        const feed = scanner(NONCE, (text) => pieces.push(text), () => {})
        chunks.forEach((chunk, i) => {
          feed(chunk)
          if (i === moment % chunks.length) feed.settle()
        })
        const printed = lines.map((text) => `${text}\n`).join('')
        expect([printed, printed.slice(0, -1)]).toContain(pieces.join(''))
      })
    )
  })
})

/**
 * A block's two streams read side by side, each passing on the other's held newline before it shows something, as
 * main reads them (decision 685): the pieces in the order they would be shown, with the stream each came from.
 */
function readPair(writes: ['out' | 'err', string][]): ['out' | 'err', string][] {
  const shown: ['out' | 'err', string][] = []
  const out: Scanner = scanner(NONCE, (text) => {
    err.settle()
    shown.push(['out', text])
  }, () => {})
  const err: Scanner = scanner(NONCE, (text) => {
    out.settle()
    shown.push(['err', text])
  }, () => {})
  for (const [stream, text] of writes) (stream === 'out' ? out : err)(text)
  return shown
}

describe('a block’s two streams, each settling the other (decision 685)', () => {
  it('starts what is printed after a line on the error stream on a line of its own', () => {
    const ends: ['out' | 'err', string][] = [['err', `\n${NONCE}\n`], ['out', `\n${NONCE} 0\n`]]
    const shown = readPair([['err', 'bash err\n'], ['out', 'bash out\n'], ...ends])
    expect(shown).toEqual([['err', 'bash err'], ['err', '\n'], ['out', 'bash out'], ['out', '\n']])
  })

  it('keeps the newline that ends what a stream shows after it, when showing it settles the other stream', () => {
    const shown = readPair([['out', 'one\n'], ['err', 'warn\n'], ['out', 'two\n'], ['out', `\n${NONCE} 0\n`]])
    expect(shown.map(([, text]) => text).join('')).toBe('one\nwarn\ntwo\n')
  })
})

describe('a block’s two streams, for any lines written to either in any order (decision 685)', () => {
  const line = fc.string({ maxLength: 12 }).filter((text) => !text.includes('\n') && !text.includes(NONCE.slice(0, 3)))
  const write = fc.tuple(fc.constantFrom<'out' | 'err'>('out', 'err'), line)

  it('shows every line whole, in the order written, each ending its own line', () => {
    fc.assert(
      fc.property(fc.array(write, { maxLength: 8 }), (lines) => {
        const writes: ['out' | 'err', string][] = lines.map(([stream, text]) => [stream, `${text}\n`])
        const shown = readPair([...writes, ['err', `\n${NONCE}\n`], ['out', `\n${NONCE} 0\n`]])
        expect(shown.map(([, text]) => text).join('')).toBe(writes.map(([, text]) => text).join(''))
      })
    )
  })
})
