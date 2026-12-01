import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { markSession, sessionsOfRun } from '../ui/sessions'

let root: string

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-sessions-'))
})

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

function session(name: string, run?: string): string {
  const dir = path.join(root, name)
  fs.mkdirSync(dir)
  if (run) markSession(dir, run)
  return dir
}

describe('sessionsOfRun', () => {
  it('finds only the sessions this run made, so a run never stops another run’s app', () => {
    const mine = session('stone-ui-a', 'run-1')
    session('stone-ui-b', 'run-2')
    session('stone-ui-c')
    session('other-d', 'run-1')
    expect(sessionsOfRun(root, 'run-1')).toEqual([mine])
  })

  it('finds nothing in an empty folder, or when no run was named', () => {
    expect(sessionsOfRun(root, 'run-1')).toEqual([])
    session('stone-ui-a', 'run-1')
    expect(sessionsOfRun(root, undefined)).toEqual([])
  })

  it('passes over a stray file that is not a session folder', () => {
    fs.writeFileSync(path.join(root, 'stone-ui-file'), 'x')
    expect(sessionsOfRun(root, 'run-1')).toEqual([])
  })
})
