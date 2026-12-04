import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { displayParser, MAX_DISPLAY_CHARS, type Piece } from '../../src/shared/display-protocol'

const ESC = '\u001b'
const BEL = '\u0007'
const ST = `${ESC}\\`
/** A one-pixel PNG, as iTerm2's imgcat would send it. */
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
const iterm = (payload: string, args = 'inline=1', end = BEL): string => `${ESC}]1337;File=${args}:${payload}${end}`
const stone = (mime: string, payload: string, end = BEL): string => `${ESC}]5379;stone;${mime};${payload}${end}`
const b64 = (text: string): string => Buffer.from(text).toString('base64')

function parseAll(...chunks: string[]): Piece[] {
  const parser = displayParser()
  return [...chunks.flatMap((chunk) => parser.push(chunk)), ...parser.end()]
}

/** Adjacent text pieces as one, since where a stream was cut is not the program's doing. */
function joined(pieces: Piece[]): Piece[] {
  const out: Piece[] = []
  for (const piece of pieces) {
    const last = out[out.length - 1]
    if ('text' in piece && last && 'text' in last) out[out.length - 1] = { text: last.text + piece.text }
    else if (!('text' in piece) || piece.text) out.push(piece)
  }
  return out
}

describe('displayParser', () => {
  it('passes plain output through untouched', () => {
    expect(parseAll('hello\n', 'world')).toEqual([{ text: 'hello\n' }, { text: 'world' }])
  })

  it('takes an image sent as iTerm2 sends one, and the text around it', () => {
    expect(parseAll(`before\n${iterm(PNG, 'name=eC5wbmc=;size=68;inline=1')}after\n`)).toEqual([
      { text: 'before\n' },
      { display: { mime: 'image/png', data: PNG } },
      { text: 'after\n' }
    ])
  })

  it('tells the image kind from its first bytes', () => {
    const kinds = [
      ['/9j/4AAQSkZJRg==', 'image/jpeg'],
      ['R0lGODlhAQABAAAAACw=', 'image/gif'],
      ['UklGRhYAAABXRUJQVlA4', 'image/webp'],
      [b64('<svg xmlns="http://www.w3.org/2000/svg"/>'), 'image/svg+xml'],
      [b64('<?xml version="1.0"?><svg/>'), 'image/svg+xml']
    ]
    for (const [payload, mime] of kinds) expect(parseAll(iterm(payload))).toEqual([{ display: { mime, data: payload } }])
  })

  it('takes Stone’s own sequence for HTML and SVG, ended by BEL or ST', () => {
    const table = b64('<table><tr><td>1</td></tr></table>')
    expect(parseAll(stone('text/html', table))).toEqual([{ display: { mime: 'text/html', data: table } }])
    expect(parseAll(stone('image/svg+xml', b64('<svg/>'), ST))).toEqual([{ display: { mime: 'image/svg+xml', data: b64('<svg/>') } }])
  })

  it('reads a sequence cut anywhere across chunks, even between ESC and its bracket', () => {
    const whole = `a${iterm(PNG)}b`
    expect(joined(parseAll(...whole.split('')))).toEqual([{ text: 'a' }, { display: { mime: 'image/png', data: PNG } }, { text: 'b' }])
    expect(parseAll('x', ESC, `]1337;File=inline=1:${PNG}`, BEL)).toEqual([{ text: 'x' }, { display: { mime: 'image/png', data: PNG } }])
  })

  it('leaves out a file iTerm2 would download rather than show, and other terminal sequences, keeping their text', () => {
    expect(parseAll(`a${iterm(PNG, 'name=eA==')}b`)).toEqual([{ text: 'a' }, { text: 'b' }])
    expect(joined(parseAll(`${ESC}]0;title${BEL}x${ESC}]8;;https://e.com${ST}link${ESC}]8;;${ST}`))).toEqual([{ text: 'xlink' }])
  })

  it('says what it could not show, rather than printing a screen of base64', () => {
    expect(parseAll(iterm(b64('just text')))).toEqual([{ dropped: 'An inline file of a kind Stone cannot show was left out.' }])
    expect(parseAll(stone('application/pdf', b64('x')))).toEqual([{ dropped: 'Output of type application/pdf cannot be shown, so it was left out.' }])
    expect(parseAll(stone('text/html', 'not base64!'))).toEqual([{ dropped: 'Output that was not base64 was left out.' }])
    expect(parseAll(stone('text/html', ''))).toEqual([{ dropped: 'Output that was not base64 was left out.' }])
  })

  it('allows line breaks inside base64, as encoders wrap it', () => {
    expect(parseAll(iterm(`${PNG.slice(0, 20)}\n${PNG.slice(20)}`))).toEqual([{ display: { mime: 'image/png', data: PNG } }])
  })

  it('leaves out a sequence over the size limit once, and carries on after it', () => {
    const parser = displayParser()
    const huge = 'A'.repeat(MAX_DISPLAY_CHARS)
    const pieces = [...parser.push(`a${ESC}]1337;File=inline=1:`), ...parser.push(huge), ...parser.push(huge), ...parser.push(`${BEL}b`), ...parser.end()]
    expect(pieces).toEqual([{ text: 'a' }, { dropped: 'An image or table over 10 MB was left out.' }, { text: 'b' }])
  })

  it('gives back an unfinished sequence as text when the stream ends, and a lone escape as itself', () => {
    expect(parseAll(`a${ESC}]1337;File=inline=1:abc`)).toEqual([{ text: 'a' }, { text: `${ESC}]1337;File=inline=1:abc` }])
    expect(parseAll(`a${ESC}[31mred`)).toEqual([{ text: `a${ESC}[31mred` }])
    expect(parseAll('a', ESC)).toEqual([{ text: 'a' }, { text: ESC }])
  })
})

describe('displayParser, for any stream', () => {
  const piece = fc.oneof(
    fc.string({ maxLength: 12 }).map((s) => s.replace(/[\u001b\u0007]/g, '')),
    fc.constant(iterm(PNG)),
    fc.constant(stone('text/html', b64('<b>x</b>'), ST)),
    fc.constant(`${ESC}]0;t${BEL}`),
    fc.constant(`${ESC}[1m`)
  )

  it('finds the same output however the stream is cut into chunks', () => {
    fc.assert(
      fc.property(fc.array(piece, { maxLength: 8 }), fc.array(fc.nat(), { maxLength: 6 }), (parts, cuts) => {
        const stream = parts.join('')
        const points = [...new Set(cuts.map((c) => c % (stream.length + 1)))].sort((a, b) => a - b)
        const chunks = [0, ...points].map((from, i, all) => stream.slice(from, all[i + 1] ?? stream.length))
        expect(joined(parseAll(...chunks))).toEqual(joined(parseAll(stream)))
      })
    )
  })

  it('keeps every character of output with no sequence in it', () => {
    fc.assert(
      fc.property(fc.array(fc.string({ maxLength: 20 }).map((s) => s.replace(/\u001b/g, '')), { maxLength: 6 }), (chunks) => {
        expect(joined(parseAll(...chunks))).toEqual(joined([{ text: chunks.join('') }]))
      })
    )
  })
})
