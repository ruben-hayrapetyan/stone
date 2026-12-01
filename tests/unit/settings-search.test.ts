import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { matchSettings, sectionInView } from '../../src/renderer/src/lib/settings-search'

const sections = [
  { title: 'Vault', rows: ['Folder /Users/me/notes', 'New notes folder Where notes land'] },
  { title: 'Appearance', rows: ['Theme Limestone, basalt', 'Editor typeface Serif reads best', 'Line width'] },
  { title: 'Claude', rows: ['API key', 'Model claude-opus'] }
]

describe('matchSettings', () => {
  it('shows everything for an empty or blank search', () => {
    for (const query of ['', '   ']) {
      expect(matchSettings(sections, query)).toEqual(sections.map((s) => ({ show: true, rows: s.rows.map(() => true) })))
    }
  })

  it('shows only the rows that mention every word typed, in any case and order', () => {
    expect(matchSettings(sections, 'SERIF typeface')).toEqual([
      { show: false, rows: [false, false] },
      { show: true, rows: [false, true, false] },
      { show: false, rows: [false, false] }
    ])
  })

  it('matches the start of words, as a person types them', () => {
    expect(matchSettings(sections, 'typef')[1].rows).toEqual([false, true, false])
    expect(matchSettings(sections, 'ypeface')[1].show).toBe(false)
  })

  it('shows a whole section when its name matches', () => {
    expect(matchSettings(sections, 'appear')[1]).toEqual({ show: true, rows: [true, true, true] })
  })

  it('finds words with a section’s name and a row’s text together', () => {
    expect(matchSettings(sections, 'claude key')[2]).toEqual({ show: true, rows: [true, false] })
  })

  it('finds words after punctuation and slashes', () => {
    expect(matchSettings(sections, 'basalt')[1].rows[0]).toBe(true)
    expect(matchSettings(sections, 'notes')[0].rows).toEqual([true, true])
    expect(matchSettings(sections, 'opus')[2].rows).toEqual([false, true])
  })

  it('shows nothing when nothing matches', () => {
    expect(matchSettings(sections, 'zebra').every((s) => !s.show)).toBe(true)
  })

  it('treats a section with no rows as shown only by its name', () => {
    expect(matchSettings([{ title: 'Empty', rows: [] }], 'empty')).toEqual([{ show: true, rows: [] }])
    expect(matchSettings([{ title: 'Empty', rows: [] }], 'other')).toEqual([{ show: false, rows: [] }])
  })
})

describe('sectionInView', () => {
  it('is the last section whose top has scrolled to the top of the list', () => {
    expect(sectionInView([0, 300, 700], 0)).toBe(0)
    expect(sectionInView([0, 300, 700], 291)).toBe(0)
    expect(sectionInView([0, 300, 700], 300)).toBe(1)
    expect(sectionInView([0, 300, 700], 5000)).toBe(2)
  })

  it('counts a section within a few pixels of the top as reached', () => {
    expect(sectionInView([0, 300, 700], 295)).toBe(1)
  })

  it('is the first section before any has been reached, and none when there are none', () => {
    expect(sectionInView([40, 300], 0)).toBe(0)
    expect(sectionInView([], 100)).toBe(-1)
  })
})

describe('matchSettings, for any settings and search', () => {
  const words = fc.array(fc.constantFrom('theme', 'Folder', 'key', 'width', 'serif', 'model'), { maxLength: 4 }).map((w) => w.join(' '))
  const settings = fc.array(fc.record({ title: words, rows: fc.array(words, { maxLength: 4 }) }), { maxLength: 4 })

  it('shows a section exactly when its name matches or one of its rows is shown', () => {
    fc.assert(
      fc.property(settings, words, (all, query) => {
        const result = matchSettings(all, query)
        expect(result).toHaveLength(all.length)
        result.forEach((section, i) => {
          expect(section.rows).toHaveLength(all[i].rows.length)
          if (section.rows.some(Boolean)) expect(section.show).toBe(true)
          if (!section.show) expect(section.rows.every((shown) => !shown)).toBe(true)
        })
      })
    )
  })

  it('never shows fewer rows for a search than for a longer search that starts with it', () => {
    fc.assert(
      fc.property(settings, words, words, (all, query, more) => {
        const wide = matchSettings(all, query).flatMap((s) => s.rows)
        const narrow = matchSettings(all, `${query} ${more}`).flatMap((s) => s.rows)
        narrow.forEach((shown, i) => {
          if (shown) expect(wide[i]).toBe(true)
        })
      })
    )
  })
})
