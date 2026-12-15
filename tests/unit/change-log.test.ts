import { describe, expect, it } from 'vitest'
import { ChangeLog } from '../../src/main/vault/change-log'

describe('the notes changed since a mark (decision 659)', () => {
  it('says everything is to be read for no mark', () => {
    const log = new ChangeLog()
    log.noteChanged('A.md')
    expect(log.since(null)).toEqual({ version: 1, paths: null })
  })

  it('names each note changed after the mark, once however often it changed', () => {
    const log = new ChangeLog()
    log.noteChanged('A.md')
    const { version } = log.since(null)
    log.noteChanged('B.md')
    log.noteChanged('C.md')
    log.noteChanged('B.md')
    expect(log.since(version)).toEqual({ version: 4, paths: ['C.md', 'B.md'] })
    expect(log.since(4)).toEqual({ version: 4, paths: [] })
  })

  it('says everything is to be read for a mark from before everything changed', () => {
    const log = new ChangeLog()
    log.noteChanged('A.md')
    log.everythingChanged()
    expect(log.since(1)).toEqual({ version: 2, paths: null })
  })

  it('names the notes changed after a mark given once everything changed', () => {
    const log = new ChangeLog()
    log.everythingChanged()
    const { version } = log.since(null)
    log.noteChanged('A.md')
    expect(log.since(version)).toEqual({ version: 2, paths: ['A.md'] })
  })
})
