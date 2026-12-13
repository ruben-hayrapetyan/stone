/**
 * An Evernote export read a part at a time (PROGRESS.md decision 408). The importer read the whole export into one
 * string, and a notebook exported with its attachments is often larger than the longest string Node can make, about
 * 512 MB, so its import failed with "That export could not be read." Each note is now found in the file's bytes as
 * they are read, and only one note at a time is made a string.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { enexNote, enexNoteBlocks, enexTitle } from '../../src/main/enex-notes'

/** The insides of the notes `enexNoteBlocks` finds in `parts`, read one after another. */
async function blocksOf(parts: Buffer[]): Promise<string[]> {
  async function* read(): AsyncGenerator<Buffer> {
    yield* parts
  }
  const found: string[] = []
  for await (const block of enexNoteBlocks(read())) found.push(block)
  return found
}

/** The export's bytes, divided where `cuts` say. */
function divided(text: string, cuts: number[]): Buffer[] {
  const bytes = Buffer.from(text)
  const at = [...new Set(cuts.map((cut) => cut % (bytes.length + 1)))].sort((a, b) => a - b)
  return [0, ...at].map((start, index) => bytes.subarray(start, [...at, bytes.length][index]))
}

describe('the notes of an Evernote export, read a part at a time (decision 408)', () => {
  const xml = '<?xml version="1.0"?><en-export><note><title>A</title></note><note><title>B</title></note></en-export>'

  it('are each note’s inside, found across the parts the file is read in', async () => {
    const at = (tag: string): number => Buffer.from(xml).indexOf(tag) + 3
    const found = await blocksOf(divided(xml, [at('<note>'), at('</note>')]))
    expect(found).toEqual(['<title>A</title>', '<title>B</title>'])
  })

  it('keep a character whose bytes two parts divide', async () => {
    const cafe = '<en-export><note><title>Café</title></note></en-export>'
    const inside = Buffer.from(cafe).indexOf('é') + 1
    expect(await blocksOf(divided(cafe, [inside]))).toEqual(['<title>Café</title>'])
  })

  it('leave out a note the export’s end cuts off, as before', async () => {
    expect(await blocksOf([Buffer.from('<en-export><note>a</note><note>b')])).toEqual(['a'])
    expect(await blocksOf([Buffer.from('<en-export></en-export>')])).toEqual([])
  })
})

describe('the notes of an Evernote export, for any parts it is read in (decision 408)', () => {
  it('are each note’s inside', async () => {
    const words = fc.array(fc.stringMatching(/^[a-zé€ü ]{0,12}$/), { minLength: 0, maxLength: 4 })
    await fc.assert(
      fc.asyncProperty(words, fc.array(fc.nat(), { maxLength: 6 }), async (titles, cuts) => {
        const xml = `<en-export>${titles.map((title) => `<note><title>${title}</title></note>`).join('\n')}</en-export>`
        expect(await blocksOf(divided(xml, cuts))).toEqual(titles.map((title) => `<title>${title}</title>`))
      })
    )
  })
})

describe('an Evernote note’s fields (decision 408)', () => {
  const task = '<task><title>Call</title><created>20240909T100000Z</created></task>'

  it('are read from it alone, past its content and its tasks', () => {
    const block =
      '<title> Caf&#233; </title><content><![CDATA[<en-note><title>No</title></en-note>]]></content>' +
      `<created>20240102T030405Z</created><tag>big plans</tag><tag>work</tag>${task}`
    expect(enexTitle(block)).toBe('Café')
    const note = enexNote(block)
    expect(note).toMatchObject({ title: 'Café', created: '2024-01-02', tags: ['big-plans', 'work'] })
    expect(note.content).toBe('<en-note><title>No</title></en-note>')
    expect(note.resources).toEqual([])
    expect(note.tasks).toHaveLength(1)
  })

  it('are none it does not have: no title, no date, no tags', () => {
    expect(enexNote(`<content>x</content>${task}`)).toMatchObject({
      title: 'Untitled',
      created: null,
      tags: [],
      content: 'x'
    })
    expect(enexNote('').content).toBe('')
  })
})
