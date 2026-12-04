/**
 * Git, read only (PROGRESS.md decision 98): nothing until the repository is
 * allowed, then the branch in the status bar, marks beside lines that differ
 * from the last commit, their old lines on a click, and comparing with the
 * last commit. The vault is a throwaway repository with a bare one as remote.
 */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const remote = mkdtempSync(path.join(os.tmpdir(), 'stone-remote-'))

const GIT_ENV = {
  ...process.env,
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.invalid',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.invalid'
}
const git = (...args: string[]): string => execFileSync('git', args, { cwd: vault, env: GIT_ENV, encoding: 'utf8' })

beforeAll(() => {
  writeVault(vault, { 'Plan.md': 'one\ntwo\nthree\n' })
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main'], { cwd: remote })
  git('init', '-q', '-b', 'main')
  git('add', '-A')
  git('commit', '-q', '-m', 'first')
  git('remote', 'add', 'origin', remote)
  git('push', '-q', '-u', 'origin', 'main')
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

interface Doc {
  relPath: string
  content: string
}

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const doc = (): Doc => ok(dir, 'doc') as Doc
const onDisk = (): string => readFileSync(path.join(vault, 'Plan.md'), 'utf8')
const editor = '.panes__pane[data-active="true"] .cm-editor'
const gitItem = (): string => evalIn(`document.querySelector('.status-bar__git')?.innerText.trim() ?? ''`)
const marks = (): string[] => evalIn(`[...document.querySelectorAll('${editor} .cm-git-mark')].map((m) => m.dataset.line + ':' + m.dataset.kind)`)

describe('before Git is allowed', () => {
  it('says the vault is in a repository, and runs no git: no branch and no marks', async () => {
    ok(dir, 'call', 'openNote', '"Plan.md"', '{"keep":true}')
    await until(() => doc(), (d) => d.relPath === 'Plan.md' && d.content !== null)
    await until(gitItem, (text) => text === 'Git')
    ok(dir, 'select', '0', '--text', 'one\nTWO\nthree\nfour\n')
    await until(() => onDisk(), (text) => text === 'one\nTWO\nthree\nfour\n', 10_000)
    await new Promise((done) => setTimeout(done, 1500))
    expect(marks()).toEqual([])
    expect(gitItem()).toBe('Git')
  })

  it('asks once, explaining why, and shows the branch when allowed', async () => {
    ok(dir, 'dialogs', '--answer', '0')
    ok(dir, 'click', 'css=.status-bar__git')
    const lastAsked = (): string => (ok(dir, 'dialogs') as { dialogs: { message: string }[] }).dialogs.at(-1)?.message ?? ''
    await until(lastAsked, (message) => message === 'Show this repository’s branch and changed lines?')
    await until(gitItem, (text) => text === 'main')
  })
})

describe('once Git is allowed', () => {
  it('marks the lines that differ from the last commit', async () => {
    await until(marks, (m) => m.length === 2)
    expect(marks()).toEqual(['2:modified', '4:added'])
  })

  it('shows a change’s old lines on a click of its mark, and puts them back', async () => {
    ok(dir, 'click', `css=${editor} .cm-git-mark[data-line="2"]`)
    await until(() => evalIn<string>(`document.querySelector('.cm-git-peek')?.innerText ?? ''`), (text) => text.includes('two'))
    ok(dir, 'click', 'css=.cm-git-peek >> text=Revert')
    await until(() => doc().content, (text) => text === 'one\ntwo\nthree\nfour\n')
    await until(() => onDisk(), (text) => text === 'one\ntwo\nthree\nfour\n', 10_000)
    await until(marks, (m) => m.join() === '4:added')
  })

  it('compares the note with its last commit', async () => {
    ok(dir, 'run', 'compare-with-last-commit')
    await until(() => evalIn<string>(`document.querySelector('${editor} .cm-compare')?.innerText.replace(/\\s+/g, ' ') ?? ''`), (text) => text.startsWith('Comparing with the last commit 1 change'))
    ok(dir, 'click', `css=${editor} .cm-compare >> text=Done`)
  })

  it('follows a commit made outside Stone: the marks go, and the branch counts it as not pushed', async () => {
    git('commit', '-q', '-am', 'four')
    ok(dir, 'run', 'refresh-git')
    await until(marks, (m) => m.length === 0, 10_000)
    await until(gitItem, (text) => text === 'main ↑1', 10_000)
  })

  it('notices a new commit on its own, without being asked', async () => {
    writeFileSync(path.join(vault, 'Plan.md'), 'one\ntwo\nthree\nfour\nfive\n')
    git('commit', '-q', '-am', 'five')
    await until(gitItem, (text) => text === 'main ↑2', 20_000)
  }, 40_000)
})
