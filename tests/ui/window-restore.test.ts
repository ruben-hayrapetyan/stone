/**
 * macOS's "The last time you opened Electron, it unexpectedly quit while
 * reopening windows" (decision 109). Test runs stop their copy of Stone by
 * force, and macOS then offered to restore windows Stone never restores
 * anyway. Stone tells macOS to keep no window state, so there is nothing to
 * offer.
 */
import { execFileSync } from 'node:child_process'
import { afterAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok } from './ctl'

// The development copy of Stone is the stock Electron bundle.
const DOMAIN = 'com.github.Electron'
const KEY = 'ApplePersistenceIgnoreState'
const { dir, vault } = newSession()

function readKey(): string | null {
  try {
    return execFileSync('defaults', ['read', DOMAIN, KEY], { encoding: 'utf8' }).trim()
  } catch {
    return null
  }
}

afterAll(() => {
  ctl(dir, 'quit')
})

describe.runIf(process.platform === 'darwin')('window state on macOS', () => {
  it('tells macOS not to keep it, so a copy stopped by force is never offered back', () => {
    try {
      execFileSync('defaults', ['delete', DOMAIN, KEY], { stdio: 'ignore' })
    } catch {
      // Not set yet; that is the starting point wanted.
    }
    expect(readKey()).toBeNull()
    ok(dir, 'launch', '--vault', vault)
    expect(readKey()).toBe('1')
  }, 120_000)
})
