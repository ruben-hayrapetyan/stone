/**
 * A command "Stop showing Git for this vault" takes back what "Show Git for this vault" allowed (PROGRESS.md decision
 * 513). Once allowed, only editing `gitRepositories` in the settings file by hand took a repository out, where VS Code
 * has `git.enabled` per workspace.
 */
import { execFileSync } from 'node:child_process'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

const GIT_ENV = {
  ...process.env,
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.invalid',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.invalid'
}
const git = (...args: string[]): string => execFileSync('git', args, { cwd: vault, env: GIT_ENV, encoding: 'utf8' })

beforeAll(() => {
  writeVault(vault, { 'Plan.md': 'one\ntwo\n' })
  git('init', '-q', '-b', 'main')
  git('add', '-A')
  git('commit', '-q', '-m', 'first')
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

interface Report {
  events: { toasts: { message: string }[] }
}

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const gitItem = (): string => evalIn(`document.querySelector('.status-bar__git')?.innerText.trim() ?? ''`)
const marks = (): number =>
  evalIn(`document.querySelectorAll('.panes__pane[data-active="true"] .cm-editor .cm-git-mark').length`)
const allowed = (): string[] => evalIn('window.stone.settings.get().then((s) => s.gitRepositories)')
const toasts = (report: Report): string[] => report.events.toasts.map((toast) => toast.message)

describe('stopping Git for a vault (decision 513)', () => {
  it('says so when Git is not shown for it', async () => {
    await until(gitItem, (text) => text === 'Git', 15_000)
    expect(toasts(ok(dir, 'run', 'stop-git') as Report)).toEqual(['Git is not shown for this vault.'])
  })

  it('takes the repository out of the settings, and the branch and marks go', async () => {
    ok(dir, 'dialogs', '--answer', '0')
    ok(dir, 'run', 'allow-git')
    await until(gitItem, (text) => text === 'main', 15_000)
    ok(dir, 'call', 'openNote', '"Plan.md"', '{"keep":true}')
    ok(dir, 'select', '0', '--text', 'one\nTWO\n')
    await until(marks, (count) => count > 0, 15_000)
    expect(allowed()).toHaveLength(1)

    const report = ok(dir, 'run', 'stop-git') as Report
    expect(toasts(report)).toEqual(['Git is no longer shown for this vault.'])
    await until(gitItem, (text) => text === 'Git', 15_000)
    await until(marks, (count) => count === 0, 15_000)
    expect(allowed()).toEqual([])
  })

  it('can be shown again, asking again', async () => {
    ok(dir, 'dialogs', '--clear', '--answer', '0')
    ok(dir, 'run', 'allow-git')
    const asked = (): string[] =>
      (ok(dir, 'dialogs') as { dialogs: { message: string }[] }).dialogs.map((dialog) => dialog.message)
    await until(asked, (messages) => messages.length > 0, 15_000)
    expect(asked()).toEqual(['Show this repository’s branch and changed lines?'])
    await until(gitItem, (text) => text === 'main', 15_000)
  })

  it('is in the menu the branch item opens on a right-click (decision 517)', async () => {
    ok(dir, 'click', 'css=.status-bar__git', '--right')
    const items = (): string[] =>
      evalIn(`[...document.querySelectorAll('.ctx [role="menuitem"]')].map((item) => item.innerText.trim())`)
    await until(items, (labels) => labels.length > 0)
    expect(items()).toEqual(['Stop showing Git for this vault'])
    ok(dir, 'click', 'css=.ctx >> text=Stop showing Git for this vault')
    const shown = (): string[] =>
      evalIn(`[...document.querySelectorAll('.toast__message')].map((toast) => toast.innerText.trim())`)
    await until(shown, (messages) => messages.includes('Git is no longer shown for this vault.'), 15_000)
    await until(gitItem, (text) => text === 'Git', 15_000)
    expect(allowed()).toEqual([])
  })
})
