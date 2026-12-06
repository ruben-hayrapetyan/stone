/**
 * A launch leaves nothing uncaught in the page. Every launch used to log
 * "Uncaught (in promise) Error (no message)", which buried real errors in the
 * console and in each failed scenario's evidence. It was the update state:
 * main answered it bare, without the envelope every other call has, so the
 * preload read it as a failure with no message.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok } from './ctl'

const { dir, vault } = newSession()
// Long enough for the launch's late work (the index, the watcher, the start page) to finish.
const SETTLE_MS = 3000

beforeAll(() => {
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

describe('launching Stone', () => {
  it('leaves no uncaught error in the page', async () => {
    await new Promise((resolve) => setTimeout(resolve, SETTLE_MS))
    const { logs } = ok(dir, 'logs') as { logs: { level: string; text: string }[] }
    expect(logs.filter((entry) => /uncaught/i.test(entry.text))).toEqual([])
  })

  it('answers the update state, and an update check, instead of failing', () => {
    const answer = (call: string): unknown =>
      ok(dir, 'eval', `await window.stone.updates.${call}().catch((error) => ({ failed: String(error) }))`).value
    expect(answer('state')).toEqual({ status: 'idle' })
    expect(answer('check')).toEqual({ status: 'error', message: 'Updates only apply to an installed build.' })
  })
})
