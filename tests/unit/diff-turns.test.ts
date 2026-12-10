import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { DiffTurns, type DiffJob } from '../../src/renderer/src/editor/diff-turns'

// The note's versions are plain numbers here; the editor's are its immutable texts.
const job = (head: string, doc: number): DiffJob<number> => ({ head, doc })

describe('DiffTurns', () => {
  it('sends the first diff asked for at once', () => {
    const turns = new DiffTurns<number>()
    expect(turns.ask(job('c1', 1))).toEqual(job('c1', 1))
  })

  it('holds a diff asked for while another runs, and sends it once that one is answered', () => {
    const turns = new DiffTurns<number>()
    turns.ask(job('c1', 1))
    expect(turns.ask(job('c1', 2))).toBeNull()
    expect(turns.answered('c1', 2)).toEqual({ fits: false, next: job('c1', 2) })
    expect(turns.answered('c1', 2)).toEqual({ fits: true, next: null })
  })

  it('keeps only the newest of the diffs asked for meanwhile', () => {
    const turns = new DiffTurns<number>()
    turns.ask(job('c1', 1))
    turns.ask(job('c1', 2))
    turns.ask(job('c1', 3))
    expect(turns.answered('c1', 3)).toEqual({ fits: false, next: job('c1', 3) })
  })

  it('does not send a diff again while it runs', () => {
    const turns = new DiffTurns<number>()
    turns.ask(job('c1', 1))
    expect(turns.ask(job('c1', 1))).toBeNull()
    expect(turns.answered('c1', 1)).toEqual({ fits: true, next: null })
  })

  it('forgets a held diff once the running one is asked for again', () => {
    const turns = new DiffTurns<number>()
    turns.ask(job('c1', 1))
    turns.ask(job('c2', 1))
    turns.ask(job('c1', 1))
    expect(turns.answered('c1', 1)).toEqual({ fits: true, next: null })
  })

  it('uses an answer only while the note and its last commit are the ones it was asked for', () => {
    const edited = new DiffTurns<number>()
    edited.ask(job('c1', 1))
    expect(edited.answered('c1', 2).fits).toBe(false)
    const committed = new DiffTurns<number>()
    committed.ask(job('c1', 1))
    expect(committed.answered('c2', 1).fits).toBe(false)
    const gitTurnedOff = new DiffTurns<number>()
    gitTurnedOff.ask(job('c1', 1))
    expect(gitTurnedOff.answered(null, 1).fits).toBe(false)
  })

  it('drops a held diff the note has moved on from, since typing will ask for a newer one', () => {
    const turns = new DiffTurns<number>()
    turns.ask(job('c1', 1))
    turns.ask(job('c1', 2))
    expect(turns.answered('c1', 3)).toEqual({ fits: false, next: null })
    expect(turns.ask(job('c1', 3))).toEqual(job('c1', 3))
  })

  it('uses no answer when no diff was sent', () => {
    expect(new DiffTurns<number>().answered('c1', 1)).toEqual({ fits: false, next: null })
  })
})

describe('DiffTurns, for any run of edits, commits, requests and answers', () => {
  type Step = 'edit' | 'commit' | 'ask' | 'answer'
  const steps = fc.array(fc.constantFrom<Step>('edit', 'commit', 'ask', 'answer'), { maxLength: 60 })

  it('runs one diff at a time, sends only the note as it stands, and uses an answer only when it fits', () => {
    fc.assert(
      fc.property(steps, (run) => {
        const turns = new DiffTurns<number>()
        let doc = 0
        let commit = 0
        let running: DiffJob<number> | null = null
        for (const step of run) {
          if (step === 'edit') doc++
          if (step === 'commit') commit++
          if (step === 'ask') {
            const sent = turns.ask(job(`c${commit}`, doc))
            if (sent !== null) {
              expect(running).toBeNull()
              expect(sent).toEqual(job(`c${commit}`, doc))
              running = sent
            }
          }
          if (step === 'answer' && running !== null) {
            const { fits, next } = turns.answered(`c${commit}`, doc)
            expect(fits).toBe(running.head === `c${commit}` && running.doc === doc)
            if (next !== null) expect(next).toEqual(job(`c${commit}`, doc))
            running = next
          }
        }
        return true
      })
    )
  })

  it('always gets the note as it stands its diff, once it is asked for and the worker catches up', () => {
    fc.assert(
      fc.property(steps, (run) => {
        const turns = new DiffTurns<number>()
        let doc = 0
        let commit = 0
        let running = false
        for (const step of run) {
          if (step === 'edit') doc++
          if (step === 'commit') commit++
          if (step === 'ask') running = turns.ask(job(`c${commit}`, doc)) !== null || running
          if (step === 'answer' && running) running = turns.answered(`c${commit}`, doc).next !== null
        }
        running = turns.ask(job(`c${commit}`, doc)) !== null || running
        let used = false
        while (running) {
          const { fits, next } = turns.answered(`c${commit}`, doc)
          used = used || fits
          running = next !== null
        }
        expect(used).toBe(true)
      })
    )
  })
})
