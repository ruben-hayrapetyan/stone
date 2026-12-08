/**
 * A folder moved while the vault was being reindexed (PROGRESS.md decision 126).
 * The two reindexes collided in the search index, the move reported "MiniSearch:
 * duplicate ID" as an error, and the tree went on drawing the folder at its old
 * place. A debian run caught it after a drag; here the reindex is started on
 * purpose, with enough notes that it is still reading when the move's own begins.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  const filler = Object.fromEntries(Array.from({ length: 300 }, (_, i) => [`Filler/Note ${i}.md`, `note ${i}\n`]))
  writeVault(vault, { ...filler, 'Drag/Moving/Inside.md': 'plum\n', 'Drag/Target/Here.md': 'pear\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

describe('moving a folder while the vault is reindexed', () => {
  it('moves it without an error, and the tree shows it once, at its new place', async () => {
    const done = ok(
      dir,
      'eval',
      // eval hands back a returned promise unawaited; a top-level await is what waits.
      `await (async () => {
        const [reindex, move] = await Promise.allSettled([
          window.stone.vault.reindex(),
          window.__stoneControl.invoke('call', ['moveFolder', ['Drag/Moving', 'Drag/Target']])
        ])
        return {
          reindex: reindex.status === 'fulfilled' ? 'done' : String(reindex.reason),
          move: move.status === 'fulfilled' && move.value.ok ? 'done' : String(move.reason ?? move.value.error)
        }
      })()`
    )
    expect(done.value).toEqual({ reindex: 'done', move: 'done' })
    const toasts = ok(dir, 'state', 'toasts').toasts as Array<{ tone: string; message: string }>
    expect(toasts.filter((toast) => toast.tone === 'error')).toEqual([])
    expect(toasts.map((toast) => toast.message)).toContain('Moved to Drag/Target.')
    const folders = await until(
      () => ok(dir, 'state', 'folders').folders as string[],
      (now) => now.includes('Drag/Target/Moving')
    )
    expect(folders).not.toContain('Drag/Moving')
    // Still so a moment later, once the watcher has caught up with the disk.
    await new Promise((settle) => setTimeout(settle, 1500))
    expect(ok(dir, 'state', 'folders').folders).not.toContain('Drag/Moving')
  }, 60_000)
})
