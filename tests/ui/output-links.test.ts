/**
 * A link in what a block showed opens in the system browser, as Jupyter opens one in a browser tab (PROGRESS.md
 * decision 692, the fourth audit's figures-outputs 23). Clicked, it navigated the output's frame, which the page's
 * rules refused, so the table turned into an empty error page until the block ran again, and nothing opened.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const HTML = [
  '<table id="t"><tr><td>1</td></tr></table>',
  '<a id="away" href="https://example.com/data">source</a> <a id="here" href="#t">top</a>'
].join('')
const SHOW = `printf '\\033]5379;stone;text/html;${Buffer.from(HTML).toString('base64')}\\007'`
const FRAME = 'document.querySelector("iframe.cm-run__html")'

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
/** Where on the screen a link in the output is. */
const linkPoint = (id: string): string =>
  evalIn(`(() => {
    const frame = ${FRAME}
    const box = frame.getBoundingClientRect()
    const link = frame.contentDocument.getElementById('${id}').getBoundingClientRect()
    return Math.round(box.left + link.left + link.width / 2) + ',' + Math.round(box.top + link.top + link.height / 2)
  })()`)

beforeAll(async () => {
  writeVault(vault, { 'Links.md': `# Links\n\n\`\`\`bash\n${SHOW}\n\`\`\`\n\nEnd.\n` })
  ok(dir, 'launch', '--vault', vault, '--settings', JSON.stringify({ codeRunConfirmed: true }))
  ok(dir, 'call', 'openNote', '"Links.md"', JSON.stringify({ keep: true }))
  ok(dir, 'run', 'focus-note')
  ok(dir, 'run', 'run-code-all')
  ok(dir, 'press', 'Mod+End')
  await until(() => evalIn<boolean>(`Boolean(${FRAME}?.contentDocument?.getElementById('away'))`), Boolean, 30_000)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

describe('a link in a block’s output (decision 692)', () => {
  it('opens in the system browser, and the output stays', async () => {
    const { events } = ok(dir, 'click', linkPoint('away'))
    expect(events.external).toEqual([{ kind: 'openExternal', target: 'https://example.com/data' }])
    await new Promise((resolve) => setTimeout(resolve, 500))
    expect(evalIn<string>(`${FRAME}.contentDocument.URL`)).toBe('about:srcdoc')
    expect(evalIn<boolean>(`Boolean(${FRAME}.contentDocument.getElementById('t'))`)).toBe(true)
  })

  it('goes to a place on the same page in the output itself', () => {
    const { events } = ok(dir, 'click', linkPoint('here'))
    expect(events.external).toEqual([])
    expect(evalIn<boolean>(`Boolean(${FRAME}.contentDocument.getElementById('t'))`)).toBe(true)
  })
})
