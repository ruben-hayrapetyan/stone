/**
 * A clipped or imported page's `data:` picture is written to the attachments folder and linked, as a pasted picture
 * is (PROGRESS.md decision 499). It came into the note as written, so a 2 MB picture was a 2 MB line; an icon stays.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { pictureInAddress, picturesAsFiles, SMALLEST_FILE } from '../../src/shared/data-pictures'

const base64Of = (bytes: number): string => Buffer.alloc(bytes, 7).toString('base64')
const BIG = base64Of(SMALLEST_FILE)
const SMALL = base64Of(SMALLEST_FILE - 1)

/** A writer that keeps what it was given and puts each file in Attachments under its name. */
function writer(): { write: (base64: string, name: string) => Promise<string>; calls: [number, string][] } {
  const calls: [number, string][] = []
  return {
    calls,
    write: async (base64, name) => {
      calls.push([Buffer.from(base64, 'base64').length, name])
      return `Attachments/${name}`
    }
  }
}

// A note teaching inline pictures came in with its example in a code block rewritten to a link to Attachments
// (decision 599).
describe('a data: picture in a code block (decision 599)', () => {
  it('is left in the code as written, and one in the text after it is still written as a file', async () => {
    const { write, calls } = writer()
    const example = `![logo](data:image/png;base64,${BIG})`
    const note = `Write it so:\n\n\`\`\`markdown\n${example}\n\`\`\`\n\nIt shows:\n\n${example}\n`
    const out = await picturesAsFiles(note, write)
    const shown = '![logo](/Attachments/logo.png)'
    expect(out).toBe(`Write it so:\n\n\`\`\`markdown\n${example}\n\`\`\`\n\nIt shows:\n\n${shown}\n`)
    expect(calls).toEqual([[SMALLEST_FILE, 'logo.png']])
  })

  it('is left in a block fenced with tildes, and in one never closed', async () => {
    const { write, calls } = writer()
    const example = `![logo](data:image/png;base64,${BIG})`
    for (const note of [`~~~\n${example}\n~~~\n`, `\`\`\`\n${example}\n`]) {
      expect(await picturesAsFiles(note, write)).toBe(note)
    }
    expect(calls).toEqual([])
  })
})

describe('a data: picture in a clip or an import (decision 499)', () => {
  it('is written as a file and linked by its words', async () => {
    const { write, calls } = writer()
    const note = `Before\n\n![The chart](data:image/png;base64,${BIG})\n\nAfter`
    expect(await picturesAsFiles(note, write)).toBe('Before\n\n![The chart](/Attachments/The%20chart.png)\n\nAfter')
    expect(calls).toEqual([[SMALLEST_FILE, 'The chart.png']])
  })

  it('is named "picture" without words, and by its kind', async () => {
    const { write, calls } = writer()
    const kinds = ['jpeg', 'svg+xml', 'GIF', 'webp', 'x-icon']
    const note = kinds.map((kind, n) => `![](<data:image/${kind};base64,${base64Of(SMALLEST_FILE + n)}>)`).join('\n')
    await picturesAsFiles(note, write)
    expect(calls.map(([, name]) => name)).toEqual(['picture.jpg', 'picture.svg', 'picture.gif', 'picture.webp'])
  })

  it('is written once however often the note shows it', async () => {
    const { write, calls } = writer()
    const once = `![a](data:image/png;base64,${BIG})`
    expect(await picturesAsFiles(`${once} ${once}`, write)).toBe('![a](/Attachments/a.png) ![a](/Attachments/a.png)')
    expect(calls).toHaveLength(1)
  })

  it('stays as written when it is small, of a kind with no file name, or not base64', async () => {
    const { write, calls } = writer()
    const note = [
      `![icon](data:image/png;base64,${SMALL})`,
      `![odd](data:image/x.weird;base64,${BIG})`,
      '![svg](data:image/svg+xml;utf8,<svg/>)',
      '![web](https://example.com/a.png)'
    ].join('\n')
    expect(await picturesAsFiles(note, write)).toBe(note)
    expect(calls).toEqual([])
  })
})

describe('a data: picture, for any size (decision 499)', () => {
  it('is a file exactly when it is not small', async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 1, max: 3 * SMALLEST_FILE }), async (bytes) => {
        const { write, calls } = writer()
        await picturesAsFiles(`![x](data:image/png;base64,${base64Of(bytes)})`, write)
        expect(calls).toEqual(bytes >= SMALLEST_FILE ? [[bytes, 'x.png']] : [])
      })
    )
  })
})

describe('a data: picture written in other ways (third audit, import 16)', () => {
  it('is a file when its base64 is wrapped, its breaks written as %0A, as a page wraps it at 76 columns', async () => {
    const { write, calls } = writer()
    const wrapped = BIG.replace(/.{76}/g, '$&%0A') + '%0D%0A'
    expect(await picturesAsFiles(`![Plot](<data:image/png;base64,${wrapped}>)`, write)).toBe(
      '![Plot](/Attachments/Plot.png)'
    )
    expect(calls).toEqual([[SMALLEST_FILE, 'Plot.png']])
  })

  it('is a file when its kind carries a parameter, as a charset or a name', async () => {
    const { write, calls } = writer()
    const note = `![A](data:image/png;charset=utf-8;base64,${BIG}) ![B](data:image/PNG;name=b.png;base64,${base64Of(1500)})`
    expect(await picturesAsFiles(note, write)).toBe('![A](/Attachments/A.png) ![B](/Attachments/B.png)')
    expect(calls.map(([, name]) => name)).toEqual(['A.png', 'B.png'])
  })

  it('is a file when its words hold escaped brackets, named by the words as the page wrote them', async () => {
    const { write, calls } = writer()
    expect(await picturesAsFiles(`![Figure \\[1\\] sales](data:image/png;base64,${BIG})`, write)).toBe(
      '![Figure \\[1\\] sales](/Attachments/Figure%20%5B1%5D%20sales.png)'
    )
    expect(calls).toEqual([[SMALLEST_FILE, 'Figure [1] sales.png']])
  })
})

describe('a picture a block drew, read from its address to be saved (decision 688)', () => {
  it('gives its bytes as base64 and the extension for its kind', () => {
    expect(pictureInAddress('data:image/png;base64,iVBORw0KGgo=')).toEqual({ base64: 'iVBORw0KGgo=', extension: 'png' })
    expect(pictureInAddress('data:image/jpeg;base64,/9j/4AAQ')).toEqual({ base64: '/9j/4AAQ', extension: 'jpg' })
    expect(pictureInAddress('data:image/svg+xml;base64,PHN2Zz4=')).toEqual({ base64: 'PHN2Zz4=', extension: 'svg' })
  })

  it('reads past a parameter before the base64', () => {
    expect(pictureInAddress('data:image/svg+xml;charset=utf-8;base64,PHN2Zz4=')?.extension).toBe('svg')
  })

  it('reads nothing from an address that holds no picture as base64', () => {
    expect(pictureInAddress('stone-file:///vault/a.png')).toBeNull()
    expect(pictureInAddress('data:text/html;base64,PGI+')).toBeNull()
    expect(pictureInAddress('data:image/svg+xml,<svg/>')).toBeNull()
    expect(pictureInAddress('data:image/x_y;base64,AAAA')).toBeNull()
  })
})

describe('a picture a block drew, for any bytes (decision 688)', () => {
  it('gives back the base64 it was drawn from', () => {
    fc.assert(
      fc.property(fc.uint8Array({ minLength: 1, maxLength: 64 }), (bytes) => {
        const base64 = Buffer.from(bytes).toString('base64')
        expect(pictureInAddress(`data:image/png;base64,${base64}`)).toEqual({ base64, extension: 'png' })
      })
    )
  })
})
