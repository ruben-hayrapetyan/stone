import { describe, expect, it } from 'vitest'
import { actionsOf, locationsOf } from '@shared/lsp-replies'

const range = { start: { line: 2, character: 4 }, end: { line: 2, character: 9 } }

describe('locationsOf', () => {
  it('reads one location, a list of them, or links to them', () => {
    expect(locationsOf({ uri: 'file:///a.py', range })).toEqual([{ uri: 'file:///a.py', range }])
    expect(locationsOf([{ uri: 'file:///a.py', range }, { uri: 'file:///b.py', range }])).toHaveLength(2)
    expect(locationsOf([{ targetUri: 'file:///c.py', targetRange: { ...range, end: { line: 9, character: 0 } }, targetSelectionRange: range }])).toEqual([
      { uri: 'file:///c.py', range }
    ])
  })

  it('reads a link with no name marked as its whole place', () => {
    expect(locationsOf([{ targetUri: 'file:///c.py', targetRange: range }])).toEqual([{ uri: 'file:///c.py', range }])
  })

  it('reads no answer as no places', () => {
    expect(locationsOf(null)).toEqual([])
  })
})

describe('actionsOf', () => {
  it('lists fixes by title, preferred ones first, and leaves out those the server says cannot be used here', () => {
    const fix = { title: 'Import os', kind: 'quickfix', edit: {} }
    const preferred = { title: 'Define x', kind: 'quickfix', isPreferred: true, edit: {} }
    const command = { title: 'Organise imports', command: 'organize' }
    const disabled = { title: 'Extract', kind: 'refactor.extract', disabled: { reason: 'Select an expression' } }
    expect(actionsOf([fix, command, preferred, disabled])).toEqual([
      { title: 'Define x', action: preferred },
      { title: 'Import os', action: fix },
      { title: 'Organise imports', action: command }
    ])
  })

  it('reads no answer as no fixes', () => {
    expect(actionsOf(null)).toEqual([])
  })
})
