/**
 * A page saved by a browser comes in as one note with its pictures (PROGRESS.md decision 600, the third audit's
 * import-clip 23). "Save page, complete" writes `Article.html` and `Article_files/`, and its stylesheet and script came
 * in as attachments and its advert's frame as the note `Article_files/ad-frame.md`.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, writeVault } from './ctl'

const { dir, vault } = newSession()
const from = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-import-saved-page-'))

beforeAll(() => {
  writeVault(from, {
    'Article.html':
      '<html><head><title>Article</title><link rel="stylesheet" href="Article_files/style.css">' +
      '<script src="Article_files/app.js"></script></head><body><article><h1>The article</h1><p>Some text.</p>' +
      '<img src="Article_files/photo.png" alt="photo"></article><iframe src="Article_files/ad-frame.html"></iframe>' +
      '</body></html>',
    'Article_files/style.css': 'body{color:red}',
    'Article_files/app.js': 'console.log(1)',
    'Article_files/photo.png': 'picture bytes',
    'Article_files/ad-frame.html': '<html><body><p>Buy now! Advert.</p></body></html>'
  })
  writeVault(vault, { 'Welcome.md': '# Welcome\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(from, { recursive: true, force: true })
})

/** Every file under a folder, by its path there. */
const filesUnder = (folder: string): string[] =>
  fs.existsSync(folder) ? (fs.readdirSync(folder, { recursive: true }) as string[]).sort() : []

describe('a page saved with its files (third audit, import-clip 23)', () => {
  it('comes in as its note and its picture, without its scripts, styles or frames', () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(from))
    ok(dir, 'eval', "window.stone.importer.run('markdown', 'Imported')")
    expect(filesUnder(path.join(vault, 'Imported'))).toEqual(['Article.md'])
    expect(filesUnder(path.join(vault, 'Attachments'))).toEqual(['photo.png'])
    const note = fs.readFileSync(path.join(vault, 'Imported', 'Article.md'), 'utf8')
    expect(note).toContain('/Attachments/photo.png')
  })
})
