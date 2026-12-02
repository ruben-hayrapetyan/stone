import { spawnSync } from 'node:child_process'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { remoteScript, sshArgs } from '../../src/shared/remote-run'

/** Runs a remote script here, as the host's shell would, with the code on stdin. */
function runHere(script: string, code: string): { out: string; status: number | null } {
  const run = spawnSync('/bin/sh', ['-c', script], { input: code, encoding: 'utf8' })
  return { out: run.stdout + run.stderr, status: run.status }
}

describe('remoteScript', () => {
  it('writes the code to a scratch file on the host and runs the command on it', () => {
    const script = remoteScript('cat {file}', 'py', 'main')
    expect(runHere(script, 'print(1)\n')).toEqual({ out: 'print(1)\n', status: 0 })
  })

  it('fills in the folder and the base name, and runs in that folder', () => {
    const script = remoteScript('cd .. && cd {dir} && ls && echo {name}', 'java', 'Main')
    expect(runHere(script, 'class Main {}').out).toBe('Main.java\nMain\n')
  })

  it('passes the command’s exit status back and leaves no scratch folder behind', () => {
    const script = remoteScript('echo {dir} > /dev/stderr; exit 7', 'sh', 'main')
    const { out, status } = runHere(script, '')
    expect(status).toBe(7)
    expect(spawnSync('/bin/sh', ['-c', `test -e '${out.trim()}'`]).status).not.toBe(0)
  })
})

describe('sshArgs', () => {
  it('runs the script through a login shell on the host, never asking for a password', () => {
    expect(sshArgs('devbox', 'echo hi')).toEqual(['-o', 'BatchMode=yes', '--', 'devbox', "sh -lc 'echo hi'"])
  })

  it('refuses a host that would be read as an option or a second word', () => {
    expect(() => sshArgs('-oProxyCommand=evil', 'x')).toThrow(/host/)
    expect(() => sshArgs('a b', 'x')).toThrow(/host/)
    expect(() => sshArgs('', 'x')).toThrow(/host/)
  })

  it('takes user@host and a name from ~/.ssh/config', () => {
    expect(sshArgs('me@10.0.0.2', 'x')[3]).toBe('me@10.0.0.2')
  })
})

describe('remote runs, for any code and file name', () => {
  it('get the code to the command byte for byte', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 60 }), fc.stringMatching(/^[A-Za-z][A-Za-z0-9_]{0,8}$/), (code, name) => {
        const { out, status } = runHere(remoteScript('cat {file}', 'txt', name), code)
        expect(status).toBe(0)
        expect(out).toBe(code)
      }),
      { numRuns: 40 }
    )
  })
})
