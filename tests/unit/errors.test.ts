import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { describeError } from '../../src/renderer/src/lib/errors'

const nodeError = (code: string, path?: string): Error & { code: string; path?: string } =>
  Object.assign(new Error(`${code}: failed, open '${path ?? ''}'`), { code, path })

describe('describeError, for filesystem errors', () => {
  it('says what to do about each error the filesystem gives, naming the file', () => {
    const at = '/Users/me/Vault/Meeting.md'
    expect(describeError(nodeError('EACCES', at))).toMatch(/^Stone is not allowed to open “Meeting.md”\. .*Privacy & Security\.$/)
    expect(describeError(nodeError('EPERM', at))).toBe('The system refused the change to “Meeting.md”. It may be locked or read-only.')
    expect(describeError(nodeError('ENOENT', at))).toMatch(/^“Meeting.md” is no longer there\./)
    expect(describeError(nodeError('ENOSPC'))).toBe('The disk is full, so nothing could be written. Free some space and try again.')
    expect(describeError(nodeError('EROFS', at))).toBe('“Meeting.md” is on a read-only disk, so it cannot be saved.')
    expect(describeError(nodeError('EBUSY', at))).toBe('“Meeting.md” is in use by another program. Close it there and try again.')
    expect(describeError(nodeError('EMFILE'))).toMatch(/^Too many files are open at once\./)
    expect(describeError(nodeError('EISDIR', at))).toBe('“Meeting.md” is a folder, not a note.')
    expect(describeError(nodeError('ENOTDIR', at))).toBe('Part of the path to “Meeting.md” is a file, not a folder.')
    expect(describeError(nodeError('EEXIST', at))).toBe('“Meeting.md” already exists. Pick a different name.')
    expect(describeError(nodeError('ENAMETOOLONG'))).toBe('That name is too long for the filesystem. Try a shorter one.')
    expect(describeError(nodeError('ETIMEDOUT'))).toBe('That took too long and was given up on. Try again.')
    expect(describeError(nodeError('ECONNREFUSED'))).toBe('Nothing answered on that address. Check the service is running.')
  })

  it('reads the code and the file from a message that crossed from the main process', () => {
    expect(describeError(new Error("EBUSY: resource busy or locked, open '/Vault/Plan.md'"))).toBe(
      '“Plan.md” is in use by another program. Close it there and try again.'
    )
  })

  it('names the file a move was of, not where it was going (decision 162)', () => {
    expect(describeError(new Error("Error invoking remote method 'notes:delete': Error: ENOENT: no such file or directory, rename '/Vault/Beta.md' -> '/Vault/.trash/Beta 2026-12-11 10.00.00.md'"))).toMatch(
      /^“Beta.md” is no longer there\./
    )
  })

  it('says “that file” when no file is named, or the path has no name in it', () => {
    expect(describeError({ code: 'EISDIR' })).toBe('that file is a folder, not a note.')
    expect(describeError({ code: 'EISDIR', path: '///' })).toBe('that file is a folder, not a note.')
  })
})

describe('describeError, for errors from Electron itself', () => {
  it('drops the remote-method wrapper Electron puts round a main-process error', () => {
    expect(describeError(new Error("Error invoking remote method 'notes:save': Error: EBUSY: resource busy, open '/Vault/Plan.md'"))).toBe(
      '“Plan.md” is in use by another program. Close it there and try again.'
    )
    expect(describeError(new Error("Error invoking remote method 'vault:open': Error: The folder is gone"))).toBe('The folder is gone')
  })

  it('says it is a bug in Stone when a value could not be sent inside the app, keeping Electron’s words as details', () => {
    const raw = 'Error processing argument at index 0, conversion failure from undefined'
    for (const message of [raw, `Error invoking remote method 'settings:set': Error: ${raw}`]) {
      expect(describeError(new Error(message))).toBe(`Stone ran into a bug, so that didn’t work. Details: ${raw}`)
    }
  })
})

describe('describeError, for mistakes in Stone’s own code', () => {
  it('says it is a bug in Stone, keeping the message as details', () => {
    const typeError = new TypeError("Cannot read properties of undefined (reading 'snapshotsEnabled')")
    expect(describeError(typeError)).toBe(
      "Stone ran into a bug, so that didn’t work. Details: Cannot read properties of undefined (reading 'snapshotsEnabled')"
    )
    expect(describeError(new ReferenceError('x is not defined'))).toBe('Stone ran into a bug, so that didn’t work. Details: x is not defined')
    expect(describeError(new RangeError('Invalid array length'))).toBe('Stone ran into a bug, so that didn’t work. Details: Invalid array length')
  })

  it('says it is a bug in Stone for one thrown in the main process, which arrives as text', () => {
    expect(describeError(new Error("TypeError: Cannot read properties of undefined (reading 'snapshotsEnabled')"))).toBe(
      "Stone ran into a bug, so that didn’t work. Details: Cannot read properties of undefined (reading 'snapshotsEnabled')"
    )
    expect(describeError(new Error("Error invoking remote method 'x': Error: RangeError: Too big"))).toBe(
      'Stone ran into a bug, so that didn’t work. Details: Too big'
    )
  })

  it('does not call a plain error a bug', () => {
    expect(describeError(new Error('Cannot read the file'))).toBe('Cannot read the file')
  })
})

describe('describeError, for anything else', () => {
  it('keeps a message it has no better words for', () => {
    expect(describeError(new Error('The note has no title'))).toBe('The note has no title')
    expect(describeError({ code: 'EWHATEVER', message: 'Odd' })).toBe('Odd')
  })

  it('reads something thrown that is not an error', () => {
    expect(describeError('plain words')).toBe('plain words')
    expect(describeError(null)).toBe('Something went wrong.')
    expect(describeError(undefined)).toBe('Something went wrong.')
    expect(describeError(new Error(''))).toBe('Something went wrong.')
  })
})

describe('describeError, for any message', () => {
  it('never shows Electron’s wrapper, and never returns nothing', () => {
    fc.assert(
      fc.property(fc.stringMatching(/^[a-z:]{1,12}$/), fc.string({ maxLength: 60 }), (channel, message) => {
        const out = describeError(new Error(`Error invoking remote method '${channel}': Error: ${message}`))
        expect(out).not.toContain('Error invoking remote method')
        expect(out.length).toBeGreaterThan(0)
      })
    )
  })
})
