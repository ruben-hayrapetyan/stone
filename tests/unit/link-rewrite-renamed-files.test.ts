/**
 * A link by name alone to a file other than a note follows the file when it is renamed (PROGRESS.md decision 579, for
 * renaming a board in the tree). Such a link is found anywhere in the vault, so a move left it as it was (decision
 * 441); a rename changed the name it is found by, and `[[Main.canvas]]` led nowhere once the board was `Plan.canvas`.
 */
import { describe, expect, it } from 'vitest'
import { rewriteLinks, type RewriteContext } from '../../src/shared/link-rewrite'

function ctx(moves: Record<string, string>): RewriteContext {
  return {
    source: { before: 'Index.md', after: 'Index.md' },
    moves: new Map(Object.entries(moves)),
    resolve: () => null,
    fileExists: (relPath) => relPath in moves
  }
}

describe('a link by name to a renamed file (decision 579)', () => {
  it('takes the new name, keeping what the link says beside it', () => {
    const renamed = ctx({ 'Boards/Main.canvas': 'Boards/Plan.canvas', 'Pics/cat.png': 'Pics/kitten.png' })
    expect(rewriteLinks('See [[Main.canvas]] and ![[cat.png|200]].', renamed)).toBe(
      'See [[Plan.canvas]] and ![[kitten.png|200]].'
    )
  })

  it('finds the file by its name as the index does, in another case', () => {
    expect(rewriteLinks('[[main.canvas]]', ctx({ 'Boards/Main.canvas': 'Boards/Plan.canvas' }))).toBe('[[Plan.canvas]]')
  })

  it('is left when the file kept its name and only moved, as a name is found anywhere', () => {
    expect(rewriteLinks('[[Main.canvas]]', ctx({ 'Boards/Main.canvas': 'Archive/Main.canvas' }))).toBe('[[Main.canvas]]')
  })

  it('is left when two renamed files had that name, as it cannot say which it meant', () => {
    const two = ctx({ 'A/x.png': 'A/y.png', 'B/x.png': 'B/z.png' })
    expect(rewriteLinks('![[x.png]]', two)).toBe('![[x.png]]')
  })
})
