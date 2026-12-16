import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildOf } from '../../src/main/index-build'

let folder = ''

beforeEach(() => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-build-'))
  fs.writeFileSync(path.join(folder, 'index.js'), 'main()')
  fs.writeFileSync(path.join(folder, 'parse-chunk.js'), 'parse()')
})

afterEach(() => {
  fs.rmSync(folder, { recursive: true, force: true })
})

describe('buildOf (decision 696)', () => {
  it('is the same for the same code and version', () => {
    expect(buildOf(folder, '1.0.0')).toBe(buildOf(folder, '1.0.0'))
  })

  it('changes with any of main’s code, a chunk of it included, and with the version', () => {
    const before = buildOf(folder, '1.0.0')
    expect(buildOf(folder, '1.0.1')).not.toBe(before)
    fs.writeFileSync(path.join(folder, 'parse-chunk.js'), 'parse(differently)')
    expect(buildOf(folder, '1.0.0')).not.toBe(before)
  })

  it('reads only main’s code, not the maps or other files beside it', () => {
    const before = buildOf(folder, '1.0.0')
    fs.writeFileSync(path.join(folder, 'index.js.map'), '{}')
    fs.mkdirSync(path.join(folder, 'chunks.js'))
    expect(buildOf(folder, '1.0.0')).toBe(before)
  })
})
