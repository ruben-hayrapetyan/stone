import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { hasUpdateFeed } from '../../src/main/update-feed'

const made: string[] = []
const resources = (): string => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-feed-'))
  made.push(dir)
  return dir
}
afterEach(() => {
  for (const dir of made.splice(0)) fs.rmSync(dir, { recursive: true, force: true })
})

describe('hasUpdateFeed', () => {
  it('is true for a release build, which carries app-update.yml', () => {
    const dir = resources()
    fs.writeFileSync(path.join(dir, 'app-update.yml'), 'provider: github\n')
    expect(hasUpdateFeed(dir)).toBe(true)
  })

  it('is false for a copy installed from your own code, which has none', () => {
    expect(hasUpdateFeed(resources())).toBe(false)
  })

  it('is false when the resources folder cannot be found', () => {
    expect(hasUpdateFeed(path.join(os.tmpdir(), 'no-such-stone-resources'))).toBe(false)
  })
})
