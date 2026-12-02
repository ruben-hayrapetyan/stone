import { spawn } from 'node:child_process'
import os from 'node:os'
import { formatterFor } from '@shared/code-format'
import { killTree } from './run-code'

/** A formatter that has not answered by now is waiting for something it will never get. */
const FORMAT_TIMEOUT_MS = 15_000

/**
 * Formats a block's code with the command set for its language: the code goes
 * in on stdin and the formatted code comes back on stdout, which is how black,
 * prettier, gofmt and rustfmt all work when given no file.
 */
export async function formatCode(request: {
  lang: string
  code: string
  formatters: Record<string, string>
  cwd: string | null
}): Promise<string> {
  const command = formatterFor(request.lang, request.formatters)
  if (!command) {
    throw new Error(`No formatter is set for ${request.lang.trim() || 'plain'} blocks. Add one in Settings, under Code.`)
  }
  const shell = process.platform === 'win32' ? (process.env.COMSPEC ?? 'cmd.exe') : (process.env.SHELL ?? '/bin/sh')
  const args = process.platform === 'win32' ? ['/d', '/s', '/c', command] : ['-lc', command]

  return await new Promise<string>((resolve, reject) => {
    const child = spawn(shell, args, {
      cwd: request.cwd ?? os.homedir(),
      stdio: ['pipe', 'pipe', 'pipe'],
      detached: process.platform !== 'win32',
      env: { ...process.env, NO_COLOR: '1', TERM: 'dumb' }
    })
    let out = ''
    let err = ''
    const timer = setTimeout(() => {
      killTree(child, 'SIGKILL')
      reject(new Error(`The formatter did not finish within ${FORMAT_TIMEOUT_MS / 1000} seconds.`))
    }, FORMAT_TIMEOUT_MS)
    child.stdout.on('data', (chunk: Buffer) => (out += chunk.toString()))
    child.stderr.on('data', (chunk: Buffer) => (err += chunk.toString()))
    child.on('error', (e) => {
      clearTimeout(timer)
      reject(new Error(`${shell} could not be started: ${e.message}`))
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      if (code === 0) resolve(out)
      else {
        const said = err.trim().split('\n').slice(-3).join(' ') || `it exited with ${code}`
        reject(new Error(`The formatter failed: ${said}`))
      }
    })
    child.stdin.on('error', () => undefined)
    child.stdin.end(request.code)
  })
}
