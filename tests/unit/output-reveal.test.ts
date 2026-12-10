import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { outputRevealDelta, revealDue, type OutputSeen, type Span } from '../../src/renderer/src/lib/output-reveal'

const view: Span = { top: 100, bottom: 800 }

describe('outputRevealDelta', () => {
  it('scrolls down just far enough to show output that ends below the window', () => {
    expect(outputRevealDelta(view, { top: 700, bottom: 730 }, { top: 730, bottom: 900 })).toBe(100)
  })

  it('stops with the block’s bar at the top when the output is taller than the room under it', () => {
    expect(outputRevealDelta(view, { top: 700, bottom: 730 }, { top: 730, bottom: 2000 })).toBe(600)
  })

  it('stays put when the output is already in sight', () => {
    expect(outputRevealDelta(view, { top: 300, bottom: 330 }, { top: 330, bottom: 600 })).toBe(0)
  })

  it('stays put when the block is out of sight, so a run does not pull the page back to it', () => {
    expect(outputRevealDelta(view, { top: 40, bottom: 70 }, { top: 70, bottom: 900 })).toBe(0)
    expect(outputRevealDelta(view, { top: 820, bottom: 850 }, { top: 850, bottom: 900 })).toBe(0)
  })
})

describe('outputRevealDelta, for any block in sight', () => {
  it('never scrolls up or the bar out of sight, and shows all of output that fits', () => {
    fc.assert(
      fc.property(fc.integer({ min: 100, max: 799 }), fc.integer({ min: 1, max: 60 }), fc.nat(3000), (barTop, barHeight, outHeight) => {
        const bar = { top: barTop, bottom: barTop + barHeight }
        const output = { top: bar.bottom, bottom: bar.bottom + outHeight }
        const delta = outputRevealDelta(view, bar, output)
        expect(delta).toBeGreaterThanOrEqual(0)
        expect(bar.top - delta).toBeGreaterThanOrEqual(view.top)
        if (output.bottom - bar.top <= view.bottom - view.top) expect(output.bottom - delta).toBeLessThanOrEqual(view.bottom)
      })
    )
  })
})

describe('revealDue', () => {
  const nothing: string[] = []
  const some = ['row 0\n']
  const more = ['row 0\nrow 1\n']

  it('reveals when output first appears under a widget already drawn', () => {
    expect(revealDue({ shown: false, done: false, output: nothing }, { shown: true, done: false, output: some })).toBe(true)
  })

  it('reveals again when the run finishes', () => {
    expect(revealDue({ shown: true, done: false, output: some }, { shown: true, done: true, output: some })).toBe(true)
  })

  it('reveals output that arrives after the run is reported finished, since Electron can deliver the result first', () => {
    expect(revealDue({ shown: true, done: true, output: some }, { shown: true, done: true, output: more })).toBe(true)
  })

  it('leaves a widget’s first draw alone, so one rebuilt over old output stays put', () => {
    expect(revealDue(null, { shown: true, done: true, output: some })).toBe(false)
  })

  it('does nothing while there is no output, finished or not', () => {
    expect(revealDue({ shown: false, done: false, output: nothing }, { shown: false, done: true, output: nothing })).toBe(false)
  })

  it('does nothing while a running block’s output grows, so the reader can scroll away from it', () => {
    expect(revealDue({ shown: true, done: false, output: some }, { shown: true, done: false, output: more })).toBe(false)
  })

  it('does nothing when a finished run is drawn again with the same output', () => {
    expect(revealDue({ shown: true, done: true, output: more }, { shown: true, done: true, output: more })).toBe(false)
  })
})

describe('revealDue, for any order the result and the output arrive in', () => {
  type Event = 'piece' | 'done' | 'redraw'

  it('last reveals once all of the output is in, and never for a draw that changed nothing', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 8 }), fc.nat(), fc.array(fc.nat(), { maxLength: 6 }), (pieces, doneAt, redraws) => {
        const events: Event[] = Array.from({ length: pieces }, (): Event => 'piece')
        events.splice(doneAt % (pieces + 1), 0, 'done')
        for (const at of redraws) events.splice(at % (events.length + 1), 0, 'redraw')

        let output: string[] = []
        let done = false
        let seen: OutputSeen | null = null
        const draw = (): boolean => {
          const now = { shown: output.length > 0, done, output }
          const due = revealDue(seen, now)
          seen = now
          return due
        }
        draw()
        let lastReveal = -1
        events.forEach((event, i) => {
          if (event === 'piece') output = [...output, `row ${i}\n`]
          if (event === 'done') done = true
          const due = draw()
          if (event === 'redraw') expect(due).toBe(false)
          if (due) lastReveal = i
        })
        const lastChange = events.reduce((last, event, i) => (event === 'redraw' ? last : i), -1)
        expect(lastReveal).toBe(lastChange)
      })
    )
  })
})
