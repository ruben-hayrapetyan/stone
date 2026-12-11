/**
 * A block whose interpreter isn't there (decision 168): the shell's own "command not found" names neither the
 * setting nor the PATH, so the run says which program the shell could not find and where its command is set.
 */
import fc from 'fast-check'
import { afterAll, describe, expect, it } from 'vitest'
import { notFoundHint } from '../../src/shared/not-found'
import { runCode } from '../../src/main/run-code'
import { endAllSessions, runInSession } from '../../src/main/code-session'

afterAll(() => endAllSessions())

const MISSING = 'stone-no-such-python {file}'

describe('notFoundHint', () => {
  it('names the program the shell could not find, and where its command is set', () => {
    expect(notFoundHint(127, 'python3 -u {file}', 'Python')).toBe(
      'The shell found no “python3” (exit 127): is it installed, and on the PATH? Python’s command is in Settings, under Code.'
    )
  })

  it('reads a quoted program as one, spaces and all', () => {
    expect(notFoundHint(127, '"/opt/my python/bin/python3" {file}', 'Python')).toContain('no “/opt/my python/bin/python3”')
    expect(notFoundHint(127, "'/opt/my python/python' {file}", 'Python')).toContain('no “/opt/my python/python”')
    expect(notFoundHint(127, '"/opt/unclosed {file}', 'Python')).toContain('no “/opt/unclosed {file}”')
  })

  it('says nothing for any other exit', () => {
    expect(notFoundHint(1, 'python3 {file}', 'Python')).toBeNull()
    expect(notFoundHint(null, 'python3 {file}', 'Python')).toBeNull()
  })
})

describe('notFoundHint, for any command', () => {
  it('names its first word after exit 127, and nothing after any other exit', () => {
    const word = fc.stringMatching(/^[a-z0-9./_-]{1,12}$/)
    fc.assert(
      fc.property(word, fc.array(word, { maxLength: 3 }), fc.integer({ min: 0, max: 255 }), (program, rest, code) => {
        const hint = notFoundHint(code, [program, ...rest].join(' '), 'Python')
        if (code === 127) expect(hint).toContain(`no “${program}”`)
        else expect(hint).toBeNull()
      })
    )
  })
})

describe.skipIf(process.platform === 'win32')('a block whose interpreter is not there', () => {
  it('run on its own, says which program the shell could not find', async () => {
    const result = await runCode({ id: 'missing-1', lang: 'python', code: 'print(1)', cwd: null, timeoutMs: 20_000, overrides: { python: MISSING }, host: null, onChunk: () => {} })
    expect(result.code).toBe(127)
    expect(result.note).toContain('no “stone-no-such-python”')
  }, 30_000)

  it('run in a notebook session, says the same rather than that the session ended', async () => {
    const run = runInSession({
      id: 'missing-2',
      lang: 'python',
      code: 'print(1)',
      notePath: 'Missing/Notebook.md',
      cwd: null,
      timeoutMs: 20_000,
      overrides: { python: MISSING },
      onChunk: () => {},
      onPhase: () => {}
    })
    await expect(run).rejects.toThrow('no “stone-no-such-python”')
  }, 30_000)
})
