/**
 * Moves Stone makes itself, counted so a note's save can wait for them (PROGRESS.md decision 615, the fourth audit's
 * long-sessions 3). In a large vault a move or a rename takes seconds, and a note saved meanwhile wrote its old path
 * back beside the moved note.
 */
import { describe, expect, it } from 'vitest'
import { createMoveGate } from '../../src/renderer/src/lib/move-gate'

const tick = (): Promise<void> => new Promise((done) => setTimeout(done, 0))

function deferred(): { promise: Promise<void>; resolve: () => void; reject: (error: Error) => void } {
  let resolve!: () => void
  let reject!: (error: Error) => void
  const promise = new Promise<void>((yes, no) => {
    resolve = yes
    reject = no
  })
  return { promise, resolve, reject }
}

describe('waiting for the moves Stone makes (decision 615)', () => {
  it('is over at once when no move is under way', async () => {
    const gate = createMoveGate()
    expect(gate.underWay()).toBe(false)
    let over = false
    void gate.settled().then(() => (over = true))
    await tick()
    expect(over).toBe(true)
  })

  it('lasts until the move ends, and gives back what the move gave', async () => {
    const gate = createMoveGate()
    const move = deferred()
    const moved = gate.during(() => move.promise.then(() => 'Notes/B.md'))
    let over = false
    void gate.settled().then(() => (over = true))
    await tick()
    expect([gate.underWay(), over]).toEqual([true, false])
    move.resolve()
    expect(await moved).toBe('Notes/B.md')
    await tick()
    expect([gate.underWay(), over]).toEqual([false, true])
  })

  it('lasts until the last of two moves made together ends', async () => {
    const gate = createMoveGate()
    const first = deferred()
    const second = deferred()
    void gate.during(() => first.promise)
    void gate.during(() => second.promise)
    let over = false
    void gate.settled().then(() => (over = true))
    first.resolve()
    await tick()
    expect(over).toBe(false)
    second.resolve()
    await tick()
    expect(over).toBe(true)
  })

  it('ends when the move fails, and the failure reaches whoever made it', async () => {
    const gate = createMoveGate()
    const move = deferred()
    const moved = gate.during(() => move.promise)
    let over = false
    void gate.settled().then(() => (over = true))
    move.reject(new Error('The folder is gone.'))
    await expect(moved).rejects.toThrow('The folder is gone.')
    await tick()
    expect(over).toBe(true)
  })
})
