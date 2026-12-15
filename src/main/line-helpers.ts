import { mkdtemp, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import type { LineHelpers } from '@shared/line-by-line'

/** Loaded by Ruby and Perl ahead of a block so that its output goes a line at a time (decision 645). */
const RUBY_SYNC = '$stdout.sync = true\n$stderr.sync = true\n'
const PERL_SYNC = 'package StoneSync;\nuse IO::Handle;\nSTDOUT->autoflush(1);\nSTDERR->autoflush(1);\n1;\n'

let written: Promise<LineHelpers> | null = null

/** The helper files, written on first use. */
export function lineHelpers(): Promise<LineHelpers> {
  written ??= (async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'stone-lines-'))
    const rubyFile = path.join(dir, 'stone_sync.rb')
    await writeFile(rubyFile, RUBY_SYNC, 'utf8')
    await writeFile(path.join(dir, 'StoneSync.pm'), PERL_SYNC, 'utf8')
    return { rubyFile, perlDir: dir }
  })()
  return written
}
