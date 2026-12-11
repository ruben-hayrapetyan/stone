import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { createRunRoutes, movedRunKey } from '../../src/renderer/src/lib/run-routes'
import { movePath } from '@shared/path-move'

describe('run routes', () => {
  it('sends a run’s output to its block', () => {
    const routes = createRunRoutes()
    routes.start('block-a', 'run-1')
    expect(routes.blockOf('run-1')).toBe('block-a')
  })

  it('still sends output that arrives after the run reported its result, which Electron does not keep in order', () => {
    const routes = createRunRoutes()
    routes.start('block-a', 'run-1')
    // Nothing ends a route when a run finishes; that was the bug.
    expect(routes.blockOf('run-1')).toBe('block-a')
  })

  it('drops output from an earlier run once the block has been run again, so it never mixes into the new output', () => {
    const routes = createRunRoutes()
    routes.start('block-a', 'run-1')
    routes.start('block-a', 'run-2')
    expect(routes.blockOf('run-1')).toBeNull()
    expect(routes.blockOf('run-2')).toBe('block-a')
  })

  it('keeps each block’s own latest run when several blocks run', () => {
    const routes = createRunRoutes()
    routes.start('block-a', 'run-1')
    routes.start('block-b', 'run-2')
    expect(routes.blockOf('run-1')).toBe('block-a')
    expect(routes.blockOf('run-2')).toBe('block-b')
  })

  it('knows nothing of a run it was never told about', () => {
    expect(createRunRoutes().blockOf('run-9')).toBeNull()
  })
})

describe('run routes after a note moves (decision 169)', () => {
  it('send a run still going to its block under the note’s new path, and start it again from there', () => {
    const routes = createRunRoutes()
    routes.start('Draft.md@1', 'run-1')
    routes.start('Other.md@1', 'run-2')
    routes.move(movePath({ kind: 'note', from: 'Draft.md', to: 'Plan.md' }))
    expect(routes.blockOf('run-1')).toBe('Plan.md@1')
    expect(routes.blockOf('run-2')).toBe('Other.md@1')
    routes.start('Plan.md@1', 'run-3')
    expect(routes.blockOf('run-1')).toBeNull()
    expect(routes.size()).toBe(2)
  })
})

describe('movedRunKey (decision 169)', () => {
  const moved = movePath({ kind: 'note', from: 'Notes/Draft.md', to: 'Notes/Plan.md' })

  it('files a block’s run under its note’s new path, keeping the block’s own id or place', () => {
    expect(movedRunKey('Notes/Draft.md@7', moved)).toBe('Notes/Plan.md@7')
    expect(movedRunKey('Notes/Draft.md#2', moved)).toBe('Notes/Plan.md#2')
  })

  it('leaves other notes’ runs, and reads a note whose name holds @ or # as the whole name', () => {
    expect(movedRunKey('Notes/Draft 2.md@7', moved)).toBe('Notes/Draft 2.md@7')
    expect(movedRunKey('Me@home #1.md@3', movePath({ kind: 'note', from: 'Me@home #1.md', to: 'Home.md' }))).toBe('Home.md@3')
  })

  it('follows a folder move to every note inside it', () => {
    expect(movedRunKey('Work/2026/Plan.md@4', movePath({ kind: 'folder', from: 'Work', to: 'Archive/Work' }))).toBe('Archive/Work/2026/Plan.md@4')
  })
})

describe('run routes, for any order of runs', () => {
  it('route exactly the latest run of each block, and remember no more runs than there are blocks', () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom('a', 'b', 'c'), { maxLength: 30 }), (blocks) => {
        const routes = createRunRoutes()
        const latest = new Map<string, string>()
        blocks.forEach((block, i) => {
          routes.start(block, `run-${i}`)
          latest.set(block, `run-${i}`)
        })
        blocks.forEach((block, i) => {
          const id = `run-${i}`
          expect(routes.blockOf(id)).toBe(latest.get(block) === id ? block : null)
        })
        expect(routes.size()).toBe(latest.size)
      })
    )
  })
})
