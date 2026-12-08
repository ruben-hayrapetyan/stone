import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { afterRead, keepsOwnText, type OpenText } from '../../src/renderer/src/lib/open-doc'

const DISK = { content: 'On disk.\n', hash: 'disk' }
const saved = (content: string, hash = 'read'): OpenText => ({ content, hash, dirty: false })
const typed = (content: string, hash = 'read'): OpenText => ({ content, hash, dirty: true })

describe('what an open note holds once a copy of its file has been read', () => {
  it('takes the copy on disk when the note is not open', () => {
    expect(afterRead(undefined, undefined, DISK)).toEqual({ content: 'On disk.\n', hash: 'disk', dirty: false })
  })

  it('takes the copy on disk and its version when the note was saved and left alone', () => {
    expect(afterRead(saved('Before.\n'), saved('Before.\n'), DISK)).toEqual({ content: 'On disk.\n', hash: 'disk', dirty: false })
  })

  // Decision 128: opening a note again put the disk copy back over typing a save had not reached.
  it('keeps typing not yet saved, and the version it was read at', () => {
    expect(afterRead(typed('Typed.\n'), typed('Typed.\n'), DISK)).toEqual({ content: 'Typed.\n', hash: 'read', dirty: true })
  })

  it('keeps typing that arrived while the file was being read', () => {
    expect(afterRead(saved('Before.\n'), typed('Before. More.\n'), DISK)).toEqual({ content: 'Before. More.\n', hash: 'read', dirty: true })
  })

  // The copy was read before the save landed, so it is older than what the editor holds.
  it('keeps the text a save finished writing while the file was being read, and that save’s version', () => {
    expect(afterRead(typed('Typed.\n'), saved('Typed.\n', 'saved'), DISK)).toEqual({ content: 'Typed.\n', hash: 'saved', dirty: false })
  })

  it('takes the copy on disk when the note was closed while the file was being read', () => {
    expect(afterRead(typed('Typed.\n'), undefined, DISK)).toEqual({ content: 'On disk.\n', hash: 'disk', dirty: false })
  })

  it('takes the copy on disk when another split opened the note meanwhile and nothing was typed', () => {
    expect(afterRead(undefined, saved('Before.\n'), DISK)).toEqual({ content: 'On disk.\n', hash: 'disk', dirty: false })
  })

  it('keeps typing done in another split that opened the note meanwhile', () => {
    expect(afterRead(undefined, typed('Typed.\n'), DISK)).toEqual({ content: 'Typed.\n', hash: 'read', dirty: true })
  })
})

describe('whether an open note keeps its own text', () => {
  it('does not when it is not open', () => {
    expect(keepsOwnText(saved('Before.\n'), undefined)).toBe(false)
  })

  it('does not when it was saved and left alone', () => {
    expect(keepsOwnText(saved('Before.\n'), saved('Before.\n'))).toBe(false)
  })

  it('does while it holds typing not yet saved', () => {
    expect(keepsOwnText(saved('Before.\n'), typed('Before.\n'))).toBe(true)
  })

  it('does when its text changed while the file was being read', () => {
    expect(keepsOwnText(saved('Before.\n'), saved('After.\n'))).toBe(true)
  })

  it('does when it held typing as the read began, though a save has written it since', () => {
    expect(keepsOwnText(typed('Typed.\n'), saved('Typed.\n', 'saved'))).toBe(true)
  })
})

const openText = fc.record({ content: fc.string({ maxLength: 6 }), hash: fc.option(fc.string({ maxLength: 3 })), dirty: fc.boolean() })
const maybeOpen = fc.option(openText, { nil: undefined })
const disk = fc.record({ content: fc.string({ maxLength: 6 }), hash: fc.option(fc.string({ maxLength: 3 })) })

describe('what an open note holds after a read, for any note and any copy on disk', () => {
  it('never replaces typing not yet saved', () => {
    fc.assert(
      fc.property(maybeOpen, openText, disk, (before, now, copy) => {
        fc.pre(now.dirty)
        expect(afterRead(before, now, copy)).toEqual(now)
      })
    )
  })

  it('is either the note’s own text or the copy on disk, never a mix of the two', () => {
    fc.assert(
      fc.property(maybeOpen, maybeOpen, disk, (before, now, copy) => {
        const result = afterRead(before, now, copy)
        const own = now !== undefined && result.content === now.content && result.hash === now.hash && result.dirty === now.dirty
        const theirs = result.content === copy.content && result.hash === copy.hash && !result.dirty
        expect(own || theirs).toBe(true)
      })
    )
  })

  it('takes the copy on disk only when nothing was typed or saved while it was read', () => {
    fc.assert(
      fc.property(maybeOpen, maybeOpen, disk, (before, now, copy) => {
        const untouched = now === undefined || (!now.dirty && (before === undefined || (!before.dirty && before.content === now.content)))
        expect(afterRead(before, now, copy)).toEqual(untouched ? { ...copy, dirty: false } : now)
      })
    )
  })
})
