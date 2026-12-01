import { afterEach, describe, expect, it } from 'vitest'
import { onRenameRequest, requestRename } from '../../src/renderer/src/lib/tree-requests'

const stops: (() => void)[] = []
afterEach(() => {
  for (const stop of stops.splice(0)) stop()
})

describe('requestRename', () => {
  it('hands the note to the tree listening, and says it was taken', () => {
    const asked: string[] = []
    stops.push(onRenameRequest((relPath) => asked.push(relPath)))
    expect(requestRename('Plans/Launch.md')).toBe(true)
    expect(asked).toEqual(['Plans/Launch.md'])
  })

  it('says no one took it when no tree is listening, so the caller can ask in a dialog', () => {
    expect(requestRename('Plans/Launch.md')).toBe(false)
  })

  it('stops handing requests to a tree that has gone', () => {
    const asked: string[] = []
    const stop = onRenameRequest((relPath) => asked.push(relPath))
    stop()
    expect(requestRename('a.md')).toBe(false)
    expect(asked).toEqual([])
  })

  it('hands it to the most recent tree only, when two are listening', () => {
    const first: string[] = []
    const second: string[] = []
    stops.push(onRenameRequest((p) => first.push(p)))
    stops.push(onRenameRequest((p) => second.push(p)))
    requestRename('a.md')
    expect(first).toEqual([])
    expect(second).toEqual(['a.md'])
  })
})
