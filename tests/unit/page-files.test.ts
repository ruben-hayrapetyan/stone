import fc from 'fast-check'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { filesFolderOf, hrefBeside, namesBeside } from '../../src/main/page-files'

describe('filesFolderOf', () => {
  it('names the folder beside an exported page for the page, as a browser saves a complete page', () => {
    expect(filesFolderOf('/out/Plan.html')).toBe(path.join('/out', 'Plan files'))
    expect(filesFolderOf('/out/Plan.HTM')).toBe(path.join('/out', 'Plan files'))
  })

  it('keeps a page name with no extension or with dots of its own', () => {
    expect(filesFolderOf('/out/Plan')).toBe(path.join('/out', 'Plan files'))
    expect(filesFolderOf('/out/v1.2 notes.html')).toBe(path.join('/out', 'v1.2 notes files'))
  })
})

describe('namesBeside', () => {
  it('keeps each file’s own name', () => {
    expect([...namesBeside(['/v/Docs/paper.pdf', '/v/big.png'])]).toEqual([
      ['/v/Docs/paper.pdf', 'paper.pdf'],
      ['/v/big.png', 'big.png']
    ])
  })

  it('numbers a second file of the same name, before its extension', () => {
    expect([...namesBeside(['/v/A/paper.pdf', '/v/B/paper.pdf', '/v/C/paper.pdf'])]).toEqual([
      ['/v/A/paper.pdf', 'paper.pdf'],
      ['/v/B/paper.pdf', 'paper 2.pdf'],
      ['/v/C/paper.pdf', 'paper 3.pdf']
    ])
  })

  it('takes names that differ in case alone as one, as a Mac’s disk reads them', () => {
    expect(namesBeside(['/v/A/Paper.pdf', '/v/B/paper.PDF']).get('/v/B/paper.PDF')).toBe('paper 2.PDF')
  })

  it('numbers a name with no extension at its end, and a dotfile as a whole', () => {
    expect([...namesBeside(['/v/A/README', '/v/B/README', '/v/A/.env', '/v/B/.env']).values()]).toEqual([
      'README',
      'README 2',
      '.env',
      '.env 2'
    ])
  })

  it('names a file asked for twice once', () => {
    expect([...namesBeside(['/v/a.pdf', '/v/a.pdf'])]).toEqual([['/v/a.pdf', 'a.pdf']])
  })
})

describe('hrefBeside', () => {
  it('links a file in the folder relatively, with its spaces and signs escaped', () => {
    expect(hrefBeside('Plan files', 'paper 2.pdf')).toBe('Plan%20files/paper%202.pdf')
    expect(hrefBeside('50% off files', 'a#b?.png')).toBe('50%25%20off%20files/a%23b%3F.png')
  })
})

describe('namesBeside, for any files', () => {
  it('gives every file a name of its own, and keeps its extension', () => {
    const part = (...options: string[]): fc.Arbitrary<string> => fc.constantFrom(...options)
    const file = fc
      .tuple(part('A', 'B', 'C'), part('x', 'X', 'y'), part('.pdf', '.PDF', '', '.png'))
      .map(([dir, stem, ext]) => `/v/${dir}/${stem}${ext}`)
    fc.assert(
      fc.property(fc.array(file, { maxLength: 12 }), (files) => {
        const names = namesBeside(files)
        expect(names.size).toBe(new Set(files).size)
        const lower = [...names.values()].map((name) => name.toLowerCase())
        expect(new Set(lower).size).toBe(lower.length)
        for (const [from, name] of names) expect(path.extname(name)).toBe(path.extname(from))
      })
    )
  })
})
