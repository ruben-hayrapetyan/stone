/**
 * A note's title and headings in the index (PROGRESS.md decision 246). The title came from the first `# ` line
 * anywhere, so a shell comment in a code block at the top named the note, and a link by that name found it; and a
 * `# ` with no words was listed as a heading and could make the title empty.
 */
import { describe, expect, it } from 'vitest'
import { parseNote } from '../../src/main/vault/parse'
import { buildLinkIndex, resolveName } from '../../src/shared/link-index'

const stat = { mtimeMs: 0, birthtimeMs: 0, size: 0 }
const meta = (raw: string) => parseNote('Notes/Setup.md', '/v/Notes/Setup.md', raw, stat).meta

describe('a note’s title in the index (decision 246)', () => {
  it('comes from the first top heading outside code and comments', () => {
    expect(meta('```bash\n# install deps\nnpm i\n```\n# Setup guide\n').title).toBe('Setup guide')
    expect(meta('~~~\n```\n# not this\n~~~\n# Real\n').title).toBe('Real')
    expect(meta('%%\n# Parked\n%%\nText\n').title).toBe('Setup')
  })

  it('is never a heading without words', () => {
    expect(meta('#   \nText\n').title).toBe('Setup')
  })
})

describe('a note’s title from its heading (decision 259)', () => {
  it('is the words the note shows, as every place that names the note shows them', () => {
    expect(meta('# **Launch** plan ^top\n').title).toBe('Launch plan')
    expect(meta('# The `api_key` and [[Plan|the plan]]\n').title).toBe('The api_key and the plan')
    expect(meta('# [](https://example.com)\n').title).toBe('Setup')
  })

  it('names the note for a link by those words', () => {
    const note = parseNote('Launch.md', '/v/Launch.md', '# **Launch** plan\n', stat).meta
    expect(resolveName(buildLinkIndex([note]), 'Launch plan')).toBe('Launch.md')
  })

  it('is taken as written from the frontmatter, which holds no markdown', () => {
    expect(meta('---\ntitle: "**Not** bold"\n---\n# Other\n').title).toBe('**Not** bold')
  })

  it('leaves the headings as written, which links compare with', () => {
    expect(meta('# **Launch** plan\n').headings).toEqual([{ level: 1, text: '**Launch** plan', line: 0 }])
  })
})

describe('a note’s headings in the index (decision 246)', () => {
  it('leave out a heading without words', () => {
    expect(meta('# \n## Part\n###\n').headings).toEqual([{ level: 2, text: 'Part', line: 1 }])
  })
})
