/**
 * Following a link to a heading lands on the heading Problems and the embeds find (PROGRESS.md decision 253).
 * The line was found by the heading's raw text, so `[[Plan#Bold part]]` opened Plan at the top when the heading
 * read "## **Bold** part", though Problems passed the link and the embed showed the section. A temporary vault.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Vault } from '../../src/main/vault/store'

let root: string
let vault: Vault

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-anchor-line-'))
  fs.writeFileSync(path.join(root, 'Plan.md'), '# Plan\n\n## **Bold** part\n\nText.\n\n## Done ^done\n\nMore.\n')
  vault = new Vault()
  await vault.open(root)
})

afterEach(async () => {
  await vault.close()
  fs.rmSync(root, { recursive: true, force: true })
})

describe('the line a link to a heading lands on (decision 253)', () => {
  it('is found whether the link writes the heading with its marks or without them, in any case', () => {
    expect(vault.anchorLine('Plan.md', 'Bold part', null)).toBe(2)
    expect(vault.anchorLine('Plan.md', '**Bold** part', null)).toBe(2)
    expect(vault.anchorLine('Plan.md', 'bold PART', null)).toBe(2)
  })

  it('is found without the block id the heading ends with', () => {
    expect(vault.anchorLine('Plan.md', 'Done', null)).toBe(6)
  })

  it('is none for a heading the note does not have', () => {
    expect(vault.anchorLine('Plan.md', 'Bold', null)).toBeNull()
  })
})
