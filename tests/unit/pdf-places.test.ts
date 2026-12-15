import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { keepPdfPlace, pdfPlace, pdfPlaceKey } from '../../src/renderer/src/lib/pdf-places'

describe('where a PDF tab was left (decision 625)', () => {
  it('is nowhere for a tab that has not shown the file yet, which starts at its first page', () => {
    expect(pdfPlace(pdfPlaceKey('tab-new', 'doc:/papers/spec.pdf'))).toBeNull()
  })

  it('is the page and zoom it was last left at', () => {
    const key = pdfPlaceKey('tab-1', 'doc:/papers/spec.pdf')
    keepPdfPlace(key, { page: 2, zoom: 1 })
    keepPdfPlace(key, { page: 3, zoom: 1.5 })
    expect(pdfPlace(key)).toEqual({ page: 3, zoom: 1.5 })
  })

  it('is kept apart for each tab, and for each file a tab has shown', () => {
    keepPdfPlace(pdfPlaceKey('tab-2', 'doc:/papers/a.pdf'), { page: 4, zoom: 1 })
    keepPdfPlace(pdfPlaceKey('tab-3', 'doc:/papers/a.pdf'), { page: 7, zoom: 2 })
    keepPdfPlace(pdfPlaceKey('tab-2', 'doc:/papers/b.pdf'), { page: 9, zoom: 0.75 })
    expect(pdfPlace(pdfPlaceKey('tab-2', 'doc:/papers/a.pdf'))).toEqual({ page: 4, zoom: 1 })
    expect(pdfPlace(pdfPlaceKey('tab-3', 'doc:/papers/a.pdf'))).toEqual({ page: 7, zoom: 2 })
    expect(pdfPlace(pdfPlaceKey('tab-2', 'doc:/papers/b.pdf'))).toEqual({ page: 9, zoom: 0.75 })
  })

  it('lets the place left longest ago go first once 64 are kept', () => {
    const key = (n: number): string => pdfPlaceKey(`tab-many-${n}`, 'doc:/papers/many.pdf')
    for (let n = 0; n < 64; n++) keepPdfPlace(key(n), { page: n + 1, zoom: 1 })
    // Read to again, so it is the newest.
    keepPdfPlace(key(0), { page: 1, zoom: 1 })
    keepPdfPlace(key(64), { page: 65, zoom: 1 })
    expect(pdfPlace(key(0))).toEqual({ page: 1, zoom: 1 })
    expect(pdfPlace(key(1))).toBeNull()
    expect(pdfPlace(key(64))).toEqual({ page: 65, zoom: 1 })
  })
})

describe('where a PDF tab was left, for any tabs and files', () => {
  it('gives back for each the last place kept, while 64 or fewer are kept', () => {
    const tabs = fc.constantFrom('t1', 't2', 't3')
    const files = fc.constantFrom('doc:/a.pdf', 'doc:/b c.pdf', 'doc:/ü.pdf')
    fc.assert(
      fc.property(fc.array(fc.tuple(tabs, files, fc.integer({ min: 1, max: 500 })), { maxLength: 20 }), (kept) => {
        const run = `run-${Math.random()}`
        const last = new Map<string, number>()
        for (const [tab, file, page] of kept) {
          keepPdfPlace(pdfPlaceKey(run + tab, file), { page, zoom: 1 })
          last.set(pdfPlaceKey(run + tab, file), page)
        }
        for (const [key, page] of last) expect(pdfPlace(key)).toEqual({ page, zoom: 1 })
      })
    )
  })
})
