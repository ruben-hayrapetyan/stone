import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { REGIONS, nextRegion, type Region } from '../../src/renderer/src/lib/focus-regions'

const all: Region[] = ['tree', 'note', 'terminal', 'panel', 'status']

describe('nextRegion', () => {
  it('goes from the file tree to the note, the terminal under it, the side panel and the status bar, then round again', () => {
    expect(nextRegion('tree', all)).toBe('note')
    expect(nextRegion('note', all)).toBe('terminal')
    expect(nextRegion('terminal', all)).toBe('panel')
    expect(nextRegion('panel', all)).toBe('status')
    expect(nextRegion('status', all)).toBe('tree')
  })

  it('goes the other way backwards, as Shift+F6 does', () => {
    expect(nextRegion('tree', all, true)).toBe('status')
    expect(nextRegion('note', all, true)).toBe('tree')
  })

  it('skips a region that is not on screen', () => {
    expect(nextRegion('note', ['tree', 'note', 'status'])).toBe('status')
    expect(nextRegion('status', ['tree', 'note', 'terminal', 'status'], true)).toBe('terminal')
    expect(nextRegion('status', ['note', 'status'])).toBe('note')
  })

  it('starts at the first region from focus outside them all, or the last going backwards', () => {
    expect(nextRegion(null, all)).toBe('tree')
    expect(nextRegion(null, all, true)).toBe('status')
  })

  it('moves on from a region that has just been hidden as though it were there', () => {
    expect(nextRegion('panel', ['tree', 'note', 'status'])).toBe('status')
    expect(nextRegion('panel', ['tree', 'note', 'status'], true)).toBe('note')
  })

  it('reads the regions on screen in their own order, whatever order they are given in', () => {
    expect(nextRegion('tree', ['status', 'note'])).toBe('note')
  })

  it('stays put when the only region on screen is the one with focus', () => {
    expect(nextRegion('note', ['note'])).toBe('note')
  })

  it('has nowhere to go with nothing on screen', () => {
    expect(nextRegion('note', [])).toBeNull()
    expect(nextRegion(null, [])).toBeNull()
  })

  it('lists the regions in the order F6 visits them', () => {
    expect(REGIONS).toEqual(all)
  })
})

describe('nextRegion, for any regions on screen', () => {
  const shownSets = fc.subarray(all, { minLength: 1 })

  it('lands on a region that is shown, and comes back round after one step per region', () => {
    fc.assert(
      fc.property(shownSets, fc.constantFrom<Region | null>(null, ...all), fc.boolean(), (shown, from, backwards) => {
        const first = nextRegion(from, shown, backwards)!
        expect(shown).toContain(first)
        let at: Region = first
        for (let i = 0; i < shown.length; i++) at = nextRegion(at, shown, backwards)!
        expect(at).toBe(first)
      })
    )
  })

  it('undoes a step forward with a step back', () => {
    fc.assert(
      fc.property(shownSets, (shown) => {
        for (const from of shown) expect(nextRegion(nextRegion(from, shown)!, shown, true)).toBe(from)
      })
    )
  })
})
