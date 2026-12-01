import { afterEach, describe, expect, it } from 'vitest'
import { onTreeRequest, requestTree, type TreeRequest } from '../../src/renderer/src/lib/tree-requests'

const stops: (() => void)[] = []
afterEach(() => {
  for (const stop of stops.splice(0)) stop()
})

describe('requestTree', () => {
  it('hands each kind of request to the part of the tree that listens for it, and says it was taken', () => {
    const asked: TreeRequest[] = []
    stops.push(onTreeRequest('rename', (request) => asked.push(request)))
    stops.push(onTreeRequest('reveal', (request) => asked.push(request)))
    stops.push(onTreeRequest('collapse-all', (request) => asked.push(request)))
    expect(requestTree({ kind: 'rename', relPath: 'Plans/Launch.md' })).toBe(true)
    expect(requestTree({ kind: 'reveal', relPath: 'Plans/Launch.md' })).toBe(true)
    expect(requestTree({ kind: 'collapse-all' })).toBe(true)
    expect(asked).toEqual([
      { kind: 'rename', relPath: 'Plans/Launch.md' },
      { kind: 'reveal', relPath: 'Plans/Launch.md' },
      { kind: 'collapse-all' }
    ])
  })

  it('does not hand a request to a listener for another kind, and says no one took it', () => {
    const asked: TreeRequest[] = []
    stops.push(onTreeRequest('rename', (request) => asked.push(request)))
    expect(requestTree({ kind: 'collapse-all' })).toBe(false)
    expect(asked).toEqual([])
  })

  it('says no one took it when no tree is listening, so the caller can do without', () => {
    expect(requestTree({ kind: 'rename', relPath: 'Plans/Launch.md' })).toBe(false)
  })

  it('stops handing requests to a tree that has gone', () => {
    const asked: TreeRequest[] = []
    const stop = onTreeRequest('collapse-all', (request) => asked.push(request))
    stop()
    stop()
    expect(requestTree({ kind: 'collapse-all' })).toBe(false)
    expect(asked).toEqual([])
  })

  it('hands it to the most recent tree only, when two are listening', () => {
    const first: TreeRequest[] = []
    const second: TreeRequest[] = []
    stops.push(onTreeRequest('collapse-all', (r) => first.push(r)))
    stops.push(onTreeRequest('collapse-all', (r) => second.push(r)))
    requestTree({ kind: 'collapse-all' })
    expect(first).toEqual([])
    expect(second).toEqual([{ kind: 'collapse-all' }])
  })
})
