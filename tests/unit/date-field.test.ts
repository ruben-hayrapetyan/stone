/**
 * The field a date property is edited in (third audit, canvas-views 15). A day with a time, `2026-12-20T14:00`, is no
 * value of a day field: the table's cell and the Properties panel showed it empty, and a day picked there was written
 * without the time.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { dateField } from '../../src/shared/date-field'

describe('the field a date is edited in', () => {
  it('is a day field for a day, or for nothing yet', () => {
    expect(dateField('2026-12-20')).toEqual({ type: 'date', value: '2026-12-20' })
    expect(dateField('')).toEqual({ type: 'date', value: '' })
    expect(dateField('  2026-12-20 ')).toEqual({ type: 'date', value: '2026-12-20' })
  })

  it('is a day-and-time field for a day with a time, written with a T or a space', () => {
    expect(dateField('2026-12-20T14:00')).toEqual({ type: 'datetime-local', value: '2026-12-20T14:00' })
    expect(dateField('2026-12-20 14:00')).toEqual({ type: 'datetime-local', value: '2026-12-20T14:00' })
    expect(dateField('2026-12-20T14:00:30')).toEqual({ type: 'datetime-local', value: '2026-12-20T14:00:30' })
  })

  it('is a text field, showing it as written, for what neither holds, as a zone or a range', () => {
    expect(dateField('2026-12-20T14:00Z')).toEqual({ type: 'text', value: '2026-12-20T14:00Z' })
    expect(dateField('2026-12-20..2026-12-24')).toEqual({ type: 'text', value: '2026-12-20..2026-12-24' })
    expect(dateField('next week')).toEqual({ type: 'text', value: 'next week' })
  })
})

describe('the field a date is edited in, for any day and time', () => {
  const two = (top: number) => fc.integer({ min: 0, max: top }).map((n) => String(n).padStart(2, '0'))
  const day = fc.tuple(fc.integer({ min: 1000, max: 9999 }), two(12), two(31)).map(([y, m, d]) => `${y}-${m}-${d}`)
  const time = fc.tuple(two(23), two(59), fc.option(two(59), { nil: undefined }))
    .map(([h, m, s]) => (s === undefined ? `${h}:${m}` : `${h}:${m}:${s}`))

  it('holds the value as written, the time and all, so leaving it changes nothing', () => {
    fc.assert(
      fc.property(day, fc.option(time, { nil: undefined }), fc.constantFrom('T', ' '), (d, t, mark) => {
        const written = t === undefined ? d : `${d}${mark}${t}`
        const field = dateField(written)
        expect(field.value.replace('T', mark)).toBe(written)
        expect(field.type).toBe(t === undefined ? 'date' : 'datetime-local')
      })
    )
  })
})
