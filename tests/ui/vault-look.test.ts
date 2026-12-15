/**
 * A vault theme and CSS snippets belong to the vault they were chosen in (PROGRESS.md decision 637, the fourth
 * audit's settings-keys 11). Settings calls it "Vault theme", but the choice lived app-wide, by path: opening another
 * vault applied that vault's unrelated Themes/Rose.css, listed a snippet it did not have, and removing the snippet
 * there removed it in the first vault too.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const second = path.join(dir, 'vault2')

beforeAll(() => {
  writeVault(vault, {
    'Home.md': '# Home\n',
    'Themes/Rose.css': '/* first rose */ body { --rose: 1; }\n',
    'Snippets/wide.css': '/* wide */ .note__wrap { --wide: 1; }\n'
  })
  fs.mkdirSync(path.join(second, 'Themes'), { recursive: true })
  fs.writeFileSync(path.join(second, 'Home.md'), '# Elsewhere\n')
  fs.writeFileSync(path.join(second, 'Themes', 'Rose.css'), '/* second rose */ body { --rose: 2; }\n')
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const styleText = (id: string): string =>
  ok(dir, 'eval', `document.getElementById('${id}')?.textContent ?? ''`).value as string
const snippets = (): string[] => ok(dir, 'state', 'settings').settings.cssSnippets as string[]

async function openVault(folder: string): Promise<void> {
  ok(dir, 'launch', '--restart', '--no-build', '--vault', folder)
  await until(() => ok(dir, 'state', 'vaultPath').vaultPath as string, (open) => open === folder, 15_000)
}

describe('a vault’s theme and snippets (decision 637)', () => {
  it('are drawn in the vault they were chosen in', async () => {
    const look = { activeTheme: 'Themes/Rose.css', cssSnippets: ['Snippets/wide.css'] }
    ok(dir, 'call', 'updateSettings', JSON.stringify(look))
    await until(() => styleText('stone-theme'), (css) => css.includes('first rose'))
    await until(() => styleText('stone-snippets'), (css) => css.includes('wide'))
  })

  it('are not drawn or listed in another vault, though it has a file of the same name', async () => {
    await openVault(second)
    await new Promise((done) => setTimeout(done, 500))
    expect(styleText('stone-theme')).not.toContain('rose')
    expect(snippets()).toEqual([])
  })

  it('are still the first vault’s when it is opened again', async () => {
    await openVault(vault)
    await until(() => styleText('stone-theme'), (css) => css.includes('first rose'), 10_000)
    expect(snippets()).toEqual(['Snippets/wide.css'])
  })
})
