/**
 * Whether a file has a write of Stone's held or on its way (PROGRESS.md decision 453). An open canvas reads its file
 * again when it changes on disk, and it must not while a change of its own is still to land, or the board would jump
 * back to what was written before, and the echo of its own write would be taken for someone else's.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PendingWrites } from '../../src/renderer/src/lib/pending-writes'

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('a file with a write of Stone’s still to land (decision 453)', () => {
  it('is busy while a write is held, and while it is on its way, and not once it has landed', async () => {
    let land = (): void => {}
    const writes = new PendingWrites<number>(
      () => new Promise<void>((resolve) => (land = resolve)),
      () => {},
      600
    )
    expect(writes.busy('Board.canvas')).toBe(false)
    writes.hold('Board.canvas', 1)
    expect(writes.busy('Board.canvas')).toBe(true)
    expect(writes.busy('Other.canvas')).toBe(false)
    await vi.advanceTimersByTimeAsync(600)
    expect(writes.busy('Board.canvas')).toBe(true)
    land()
    await vi.advanceTimersByTimeAsync(0)
    expect(writes.busy('Board.canvas')).toBe(false)
  })
})
