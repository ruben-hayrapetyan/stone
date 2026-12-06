/**
 * A wait that gives up leaves evidence behind. Rare failures in full runs
 * ("the palette found no notes") could not be explained afterwards, because
 * nothing recorded what the app looked like at that moment.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

async function failedWait(): Promise<Error> {
  try {
    await until(() => 'never', (value) => value === 'accepted', 300)
  } catch (error) {
    return error as Error
  }
  throw new Error('The wait was expected to give up')
}

function folderNamedIn(message: string): string {
  const match = /Evidence: (.+)$/m.exec(message)
  if (!match) throw new Error(`No evidence folder named in: ${message}`)
  return match[1]
}

describe('a wait that gives up', () => {
  it('names a folder with the app state, the screen and the logs at that moment', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Welcome.md'), '{"keep":true}')
    const error = await failedWait()
    expect(error.message).toMatch(/^Waited 300 ms; the last value was "never"/)
    const folder = folderNamedIn(error.message)
    expect(path.basename(folder)).toMatch(/names-a-folder-with-the-app-state/)

    const state = JSON.parse(fs.readFileSync(path.join(folder, 'state.json'), 'utf8'))
    expect(state).toMatchObject({ ready: true, notes: 3, activeRelPath: 'Welcome.md' })
    expect(fs.readFileSync(path.join(folder, 'screen.txt'), 'utf8')).toContain('Welcome')
    expect(fs.statSync(path.join(folder, 'screen.png')).size).toBeGreaterThan(1000)
    expect(fs.existsSync(path.join(folder, 'console.txt'))).toBe(true)
    expect(fs.readFileSync(path.join(folder, 'app-output.txt'), 'utf8').length).toBeGreaterThan(0)
  })

  it('still fails with its own message when the app is gone', async () => {
    ok(dir, 'quit')
    const error = await failedWait()
    expect(error.message).toMatch(/^Waited 300 ms; the last value was "never"/)
    const folder = folderNamedIn(error.message)
    expect(fs.readFileSync(path.join(folder, 'state.json'), 'utf8')).toMatch(/error/i)
  })
})
