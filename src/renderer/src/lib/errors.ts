/**
 * Turn a thrown error into something a person can act on.
 *
 * Most failures in Stone originate in the filesystem and arrive as Node's own
 * message — `EACCES: permission denied, open '/Users/you/Vault/Meeting.md'`.
 * That names the problem accurately and tells the reader nothing about what to
 * do next, which is the difference between an error message and a diagnostic.
 *
 * The error toast's Copy button copies these words, not the original error.
 */

interface Errno {
  code?: string
  path?: string
  message?: string
}

/** The file at the end of a Node error, for a message that can name it. */
function subject(err: Errno): string {
  if (!err.path) return 'that file'
  const name = err.path.split(/[\\/]/).filter(Boolean).pop()
  return name ? `“${name}”` : 'that file'
}

const BY_CODE: Record<string, (err: Errno) => string> = {
  EACCES: (e) =>
    `Stone is not allowed to open ${subject(e)}. Check the folder's permissions, or — on macOS — ` +
    `grant Stone access to the disk it lives on in System Settings › Privacy & Security.`,
  EPERM: (e) => `The system refused the change to ${subject(e)}. It may be locked or read-only.`,
  ENOENT: (e) =>
    `${subject(e)} is no longer there. Something outside Stone may have moved or deleted it — ` +
    `rebuilding the vault index will resync the list.`,
  ENOSPC: () => 'The disk is full, so nothing could be written. Free some space and try again.',
  EROFS: (e) => `${subject(e)} is on a read-only disk, so it cannot be saved.`,
  EBUSY: (e) => `${subject(e)} is in use by another program. Close it there and try again.`,
  EMFILE: () =>
    'Too many files are open at once. Restarting Stone will clear them; a very large vault may ' +
    'also need a higher open-file limit.',
  EISDIR: (e) => `${subject(e)} is a folder, not a note.`,
  ENOTDIR: (e) => `Part of the path to ${subject(e)} is a file, not a folder.`,
  EEXIST: (e) => `${subject(e)} already exists. Pick a different name.`,
  ENAMETOOLONG: () => 'That name is too long for the filesystem. Try a shorter one.',
  ETIMEDOUT: () => 'That took too long and was given up on. Try again.',
  ECONNREFUSED: () => 'Nothing answered on that address. Check the service is running.'
}

// What Electron puts in front of an error thrown by a main-process handler; it names a channel, not a problem.
const ELECTRON_WRAPPER = /^Error invoking remote method '[^']*': (?:Error: )?/
// A mistake in Stone's code thrown in the main process, as shared/error-text.ts sends it.
const CODE_MISTAKE = /^(?:TypeError|ReferenceError|RangeError): /
// Electron's words when a value cannot be sent to the main process at all, which only a bug in Stone causes.
const SEND_FAILURE = /^Error processing argument at index \d+, conversion failure/

export function describeError(error: unknown): string {
  const err = (error ?? {}) as Errno
  const raw = (typeof err.message === 'string' ? err.message : error == null ? '' : String(error)).replace(ELECTRON_WRAPPER, '')
  const mistake = CODE_MISTAKE.exec(raw)
  if (SEND_FAILURE.test(raw) || mistake || error instanceof TypeError || error instanceof ReferenceError || error instanceof RangeError) {
    // The original stays as details: the toast's Copy copies only what it shows, and a report needs it.
    return `Stone ran into a bug, so that didn’t work. Details: ${mistake ? raw.slice(mistake[0].length) : raw}`
  }
  if (raw.trim() === '') return 'Something went wrong.'

  // Node puts the code on the error object, but an error that has crossed the
  // IPC boundary arrives as a plain message with the code on the front.
  const code = err.code ?? /^([A-Z]{4,12}):/.exec(raw)?.[1]
  const explain = code ? BY_CODE[code] : undefined
  if (!explain) return raw

  // The path survives the boundary the same way the code does: the first one named, which for a move is the file
  // moved, not where it was going (decision 162).
  const path = err.path ?? /,[^'"]*['"]([^'"]+)['"]/.exec(raw)?.[1]
  return explain({ ...err, path })
}
