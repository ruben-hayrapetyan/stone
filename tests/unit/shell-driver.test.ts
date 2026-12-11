/**
 * The driver bash and zsh blocks in a notebook note run through (PROGRESS.md decisions 90 and 151), run by the
 * shell itself: zsh refused it at the start, since it set `status`, which zsh keeps read-only.
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { CODE_KERNELS } from '@shared/code-kernels'

const NONCE = 'n0nce'
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-shell-driver-'))
afterAll(() => fs.rmSync(folder, { recursive: true, force: true }))

const installed = (shell: string): boolean => spawnSync(shell, ['-c', 'exit 0']).status === 0

/** Feed blocks to the driver as a session does, and return what it printed. */
function run(shell: string, blocks: string[]): { stdout: string; stderr: string; status: number | null } {
  const kernel = CODE_KERNELS.find((one) => one.id === shell)!
  const file = path.join(folder, `${shell}-${kernel.driver!.name}`)
  fs.writeFileSync(file, kernel.driver!.source)
  const input = blocks.map((code, i) => kernel.wire(code, NONCE, String(i + 1))).join('')
  const result = spawnSync(shell, [file, NONCE], { input, encoding: 'utf8', env: { PATH: process.env.PATH ?? '' } })
  return { stdout: result.stdout, stderr: result.stderr, status: result.status }
}

describe.each(['bash', 'zsh'])('the %s driver', (shell) => {
  it.runIf(installed(shell))('runs each block, keeps a variable for the next, and ends each with its exit status', () => {
    const { stdout, stderr, status } = run(shell, ['x=41', 'echo $((x + 1))', 'false'])
    expect(stderr).not.toMatch(/read-only/)
    expect(stdout).toBe(`\n${NONCE} 0\n42\n\n${NONCE} 0\n\n${NONCE} 1\n`)
    expect(status).toBe(0)
  })
})
