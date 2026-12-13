import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { scanner } from '../../src/shared/session-scanner'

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
