import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Terminals } from '../../src/main/terminal'

/** A plain shell rather than the user's own, whose profile could print anything. */
const SH = { file: '/bin/sh', args: [] }

let dir: string
let terminals: Terminals
let output: Map<string, string>
let exits: { owner: number; id: string; code: number }[]

const until = async (check: () => boolean, ms = 5000): Promise<void> => {
  const end = Date.now() + ms
  while (!check() && Date.now() < end) await new Promise((r) => setTimeout(r, 25))
  expect(check()).toBe(true)
}
const printed = (id: string): string => output.get(id) ?? ''

beforeEach(() => {
  dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'stone-term-')))
  output = new Map()
  exits = []
  terminals = new Terminals(
    {
      data: (_owner, id, data) => output.set(id, printed(id) + data),
      exit: (owner, id, code) => exits.push({ owner, id, code })
    },
    () => SH
  )
})

afterEach(async () => {
  await terminals.closeAll()
  fs.rmSync(dir, { recursive: true, force: true })
})

describe.skipIf(process.platform === 'win32')('Terminals', () => {
  it('starts a shell in the folder asked, and passes on what it prints', async () => {
    const { id } = terminals.open({ owner: 1, cwd: dir, cols: 80, rows: 24 })
    terminals.write(id, 'pwd\n')
    await until(() => printed(id).includes(dir))
  })

  it('tells the shell its size, and its new size when resized', async () => {
    const { id } = terminals.open({ owner: 1, cwd: dir, cols: 80, rows: 24 })
    terminals.write(id, 'stty size\n')
    await until(() => printed(id).includes('24 80'))
    terminals.resize(id, 100, 30)
    terminals.write(id, 'stty size\n')
    await until(() => printed(id).includes('30 100'))
  })

  it('gives programs a terminal type they understand', async () => {
    const { id } = terminals.open({ owner: 1, cwd: dir, cols: 80, rows: 24 })
    terminals.write(id, 'echo "[$TERM $COLORTERM]"\n')
    await until(() => printed(id).includes('[xterm-256color truecolor]'))
  })

  it('names each window’s tabs after the shell, numbering the second', () => {
    expect(terminals.open({ owner: 1, cwd: dir, cols: 80, rows: 24 }).name).toBe('sh')
    expect(terminals.open({ owner: 1, cwd: dir, cols: 80, rows: 24 }).name).toBe('sh 2')
    expect(terminals.open({ owner: 2, cwd: dir, cols: 80, rows: 24 }).name).toBe('sh')
  })

  it('says when a shell ends on its own, and then ignores what is sent to it', async () => {
    const { id } = terminals.open({ owner: 7, cwd: dir, cols: 80, rows: 24 })
    terminals.write(id, 'exit 3\n')
    await until(() => exits.length === 1)
    expect(exits[0]).toEqual({ owner: 7, id, code: 3 })
    expect(() => terminals.write(id, 'pwd\n')).not.toThrow()
    terminals.resize(id, 10, 10)
  })

  it('ends a shell when its tab closes, and every shell of a window when the window goes', async () => {
    const one = terminals.open({ owner: 1, cwd: dir, cols: 80, rows: 24 })
    const two = terminals.open({ owner: 2, cwd: dir, cols: 80, rows: 24 })
    const three = terminals.open({ owner: 2, cwd: dir, cols: 80, rows: 24 })
    await terminals.close(one.id)
    expect(exits.map((e) => e.id)).toEqual([one.id])
    await terminals.closeOwner(2)
    expect(exits.map((e) => e.id).sort()).toEqual([one.id, two.id, three.id].sort())
  })

  it('says plainly when its shell is not there, rather than opening one that ends at once (decision 163)', () => {
    const missing = new Terminals({ data: () => {}, exit: () => {} }, () => ({ file: '/no/such/shell', args: [] }))
    expect(() => missing.open({ owner: 1, cwd: dir, cols: 80, rows: 24 })).toThrow(
      'The shell “/no/such/shell” isn’t there, so no terminal could start. Stone starts the shell $SHELL names.'
    )
  })

  it('opens in the nearest folder above it when the folder asked for has gone, not the home folder (decision 168)', async () => {
    const { id } = terminals.open({ owner: 1, cwd: path.join(dir, 'gone', 'deeper'), cols: 80, rows: 24 })
    terminals.write(id, 'pwd; echo done\n')
    await until(() => /\ndone/.test(printed(id)))
    const shown = printed(id)
    expect(shown.includes(`${fs.realpathSync(dir)}\r\n`) || shown.includes(`${dir}\r\n`)).toBe(true)
  })
})
