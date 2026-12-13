/**
 * A picture replaced on disk is shown anew (PROGRESS.md decision 460). The page keeps a picture it has loaded for as
 * long as it runs, by its address, so one saved over under the same name, a screenshot taken again or a diagram
 * exported again, showed the old picture until Stone was started again, even in a note opened afresh. Its address now
 * carries how many times the file has changed, as Obsidian's carries the file's time.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { FileVersions } from '../../src/renderer/src/lib/file-versions'

const PIC = 'stone-file://vault/Attachments/pic.png'

describe('the address of a file that may have changed (decision 460)', () => {
  it('is as it was for a file that has not changed', () => {
    expect(new FileVersions().url(PIC, 'Attachments/pic.png')).toBe(PIC)
  })

  it('carries how many times the file has changed', () => {
    const versions = new FileVersions()
    versions.bump('Attachments/pic.png')
    expect(versions.url(PIC, 'Attachments/pic.png')).toBe(`${PIC}?v=1`)
    versions.bump('Attachments/pic.png')
    expect(versions.url(PIC, 'Attachments/pic.png')).toBe(`${PIC}?v=2`)
  })

  it('keeps the query that names a picture alone', () => {
    const versions = new FileVersions()
    versions.bump('pic.png')
    expect(versions.url(`${PIC}?by-name`, 'pic.png')).toBe(`${PIC}?by-name&v=1`)
  })

  it('counts a file of the same name anywhere, in any case, as a picture named alone may be any of them', () => {
    const versions = new FileVersions()
    versions.bump('Elsewhere/PIC.PNG')
    expect(versions.url(PIC, 'pic.png')).toBe(`${PIC}?v=1`)
  })

  it('leaves alone a picture of another name, and a web address', () => {
    const versions = new FileVersions()
    versions.bump('other.png')
    versions.bump('pic.png')
    expect(versions.url('stone-file://vault/photo.png', 'photo.png')).toBe('stone-file://vault/photo.png')
    expect(versions.url('https://example.com/pic.png', 'https://example.com/pic.png')).toBe('https://example.com/pic.png')
  })
})

describe('the address of a file that may have changed, for any changes', () => {
  it('differs after each change to a file of its name, and only then', () => {
    const name = fc.constantFrom('pic.png', 'Pics/pic.png', 'PIC.png', 'other.png', 'Pics/other.png')
    fc.assert(
      fc.property(fc.array(name, { maxLength: 12 }), (changes) => {
        const versions = new FileVersions()
        let last = versions.url(PIC, 'pic.png')
        for (const changed of changes) {
          versions.bump(changed)
          const next = versions.url(PIC, 'pic.png')
          expect(next !== last).toBe(changed.toLowerCase().endsWith('pic.png'))
          last = next
        }
      })
    )
  })
})
