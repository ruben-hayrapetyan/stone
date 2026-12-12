/**
 * Stone does not write over a canvas or comments it could not read (PROGRESS.md decision 269). Each opened empty,
 * and the first card or comment added was written in place of everything the file held. Now the change is refused
 * with a message, and the file stays as it was until it is fixed.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

const BROKEN_CANVAS = '{"nodes": [{"id": "a", "type": "text", "text": "Kept", "x": 0, "y": 0, "width": 250, "height": 100},], "edges": []}'
const BROKEN_COMMENTS = '[{"id":"c1","relPath":"Plan.md","anchor":"Ship it.","body":"Kept","createdAt":1,"resolved":false},]'

beforeAll(() => {
  writeVault(vault, {
    'Plan.md': '# Plan\n\nShip it.\n',
    'Board.canvas': BROKEN_CANVAS,
    '.stone/comments.json': BROKEN_COMMENTS
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const onDisk = (relPath: string): string => fs.readFileSync(path.join(vault, relPath), 'utf8')
const messages = (): string[] => (ok(dir, 'state', 'toasts').toasts as { message: string }[]).map((toast) => toast.message)

/** Waits until Stone has said something about the file or written it, then reads both. */
const outcome = (relPath: string, was: string): Promise<[string[], string]> =>
  until(
    () => [messages(), onDisk(relPath)] as [string[], string],
    ([said, now]) => now !== was || said.some((message) => message.includes('could not be read')),
    5000
  )

describe('a file Stone could not read (decision 269)', () => {
  it('is a canvas that a new card does not write over', async () => {
    ok(dir, 'run', 'view-canvas')
    await until(() => ok(dir, 'eval', "[...document.querySelectorAll('button')].some((b) => b.innerText.trim() === 'Text card')").value, Boolean)
    ok(dir, 'eval', "[...document.querySelectorAll('button')].find((b) => b.innerText.trim() === 'Text card').click()")
    const [said, now] = await outcome('Board.canvas', BROKEN_CANVAS)
    expect(now).toBe(BROKEN_CANVAS)
    expect(said).toContain('"Board.canvas" could not be read, so Stone won\'t change it until it is fixed.')
  })

  it('is the comments file, which a new comment does not write over', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Plan.md'), '{"keep":true}')
    await until(() => ok(dir, 'doc').relPath as string, (rel) => rel === 'Plan.md')
    ok(dir, 'call', 'addComment', JSON.stringify('Ship it.'), JSON.stringify('New'))
    const [said, now] = await outcome('.stone/comments.json', BROKEN_COMMENTS)
    expect(now).toBe(BROKEN_COMMENTS)
    expect(said.join('\n')).toContain(".stone/comments.json could not be read, so Stone won't change it until it is fixed.")
  })
})
