/**
 * Pictures and tables from Python blocks (PROGRESS.md decision 97): the
 * helpers Stone puts on PYTHONPATH, a block run on its own, and a notebook
 * block's last value. Real python3. The matplotlib cases run only where
 * python3 has matplotlib, since tests may not install it.
 */
import { execFileSync, spawnSync } from 'node:child_process'
import { afterAll, describe, expect, it } from 'vitest'
import { displayParser, type DisplayItem, type Piece } from '../../src/shared/display-protocol'
import { displayEnv } from '../../src/main/python-display'
import { runCode } from '../../src/main/run-code'
import { endAllSessions, runInSession } from '../../src/main/code-session'

afterAll(() => endAllSessions())

const decode = (item: DisplayItem): string => Buffer.from(item.data, 'base64').toString('utf8')

/** A stand-in for pyplot with one figure open, so figures are tested where python3 has no matplotlib. Nine lines. */
const FAKE_PYPLOT = [
  'import sys, types',
  'class Figure:',
  '    def savefig(self, buffer, **options): buffer.write(b"PNG of the failing block")',
  'open_figures = {1: Figure()}',
  'pyplot = types.ModuleType("matplotlib.pyplot")',
  'pyplot.get_fignums = lambda: sorted(open_figures)',
  'pyplot.figure = lambda number: open_figures[number]',
  'pyplot.close = lambda which: open_figures.clear()',
  'sys.modules["matplotlib.pyplot"] = pyplot'
].join('\n')

/** What the output shows, with each picture or table as `mime: decoded`. */
function shown(pieces: Piece[]): string[] {
  return pieces.flatMap((p) => ('text' in p ? (p.text ? [p.text] : []) : 'display' in p ? [`${p.display.mime}: ${decode(p.display)}`] : [`dropped: ${p.dropped}`]))
}

async function python(code: string): Promise<string[]> {
  const out = execFileSync('python3', ['-c', code], { env: { ...process.env, ...(await displayEnv(process.env)) }, encoding: 'utf8' })
  const parser = displayParser()
  return shown([...parser.push(out), ...parser.end()])
}

const CLASSES = `
from stone_display import display
class Html:
    def _repr_html_(self): return "<table><tr><td>1</td></tr></table>"
class Both:
    def _repr_png_(self): return b"\\x89PNG fake"
    def _repr_html_(self): return "<b>html wins</b>"
class Svg:
    def _repr_svg_(self): return ("<svg/>", {"isolated": True})
class Broken:
    def _repr_html_(self): raise ValueError("no")
    def _repr_svg_(self): return None
    def __repr__(self): return "Broken()"
`

describe('stone_display', () => {
  it('shows a value as Jupyter would: its HTML first, then SVG, then a picture', async () => {
    expect(await python(`${CLASSES}\ndisplay(Html(), Both(), Svg())`)).toEqual([
      'text/html: <table><tr><td>1</td></tr></table>',
      'text/html: <b>html wins</b>',
      'image/svg+xml: <svg/>'
    ])
  })

  it('prints text, and the repr of anything with no picture, including one whose picture fails', async () => {
    expect(await python(`${CLASSES}\ndisplay("plain", 3, Broken(), Html)`)).toEqual(["plain\n3\nBroken()\n<class '__main__.Html'>\n"])
  })

  it('does nothing about figures when matplotlib was never imported', async () => {
    expect(await python('import stone_display\nstone_display.show_open_figures()\nprint("ok")')).toEqual(['ok\n'])
  })

  it('keeps PYTHONPATH and MPLBACKEND the user already set', async () => {
    const env = await displayEnv({ PYTHONPATH: '/mine', MPLBACKEND: 'agg' })
    expect(env.PYTHONPATH.endsWith(':/mine')).toBe(true)
    expect(env.MPLBACKEND).toBe('agg')
    expect((await displayEnv({})).MPLBACKEND).toBe('module://stone_matplotlib')
  })
})

describe('a block that shows pictures', () => {
  it('sends them apart from its text when run on its own', async () => {
    const items: string[] = []
    let text = ''
    const result = await runCode({
      id: 'display-once',
      lang: 'python',
      code: `${CLASSES}\nprint("before")\ndisplay(Html())\nprint("after")`,
      cwd: null,
      timeoutMs: 20_000,
      overrides: {},
      host: null,
      onChunk: (_s, t) => (text += t),
      onDisplay: (item) => items.push(`${item.mime}: ${decode(item)}`)
    })
    expect(result.code).toBe(0)
    expect(text).toBe('before\nafter\n')
    expect(items).toEqual(['text/html: <table><tr><td>1</td></tr></table>'])
  }, 30_000)

  /** A block run on its own, with what it printed, what it showed and how it ended. */
  async function runAlone(code: string): Promise<{ code: number | null; out: string; err: string; items: string[] }> {
    const shown = { out: '', err: '', items: [] as string[] }
    const result = await runCode({
      id: `alone-${code.length}`,
      lang: 'python',
      code,
      cwd: null,
      timeoutMs: 20_000,
      overrides: {},
      host: null,
      onChunk: (stream, text) => (stream === 'out' ? (shown.out += text) : (shown.err += text)),
      onDisplay: (item) => shown.items.push(`${item.mime}: ${decode(item)}`)
    })
    return { code: result.code, ...shown }
  }

  it('has display() without an import, and draws a figure left open, as in a notebook (decision 644)', async () => {
    const classes = CLASSES.replace('from stone_display import display\n', '')
    const run = await runAlone(`${classes}\n${FAKE_PYPLOT}\ndisplay(Html())`)
    expect(run.items).toEqual(['text/html: <table><tr><td>1</td></tr></table>', 'image/png: PNG of the failing block'])
    expect(run.code).toBe(0)
  }, 30_000)

  it('runs the block as __main__ with its exit code, and names its lines when it fails (decision 644)', async () => {
    expect(await runAlone('import sys\nprint(__name__)\nsys.exit(3)')).toMatchObject({ code: 3, out: '__main__\n' })
    const failed = await runAlone(`${FAKE_PYPLOT}\nx = 1\nraise ValueError("boom")`)
    expect(failed.code).toBe(1)
    expect(failed.err).toMatch(/main\.py", line 11, in <module>\n\s+raise ValueError\("boom"\)\nValueError: boom/)
    expect(failed.err).not.toMatch(/runpy|stone_run/)
    expect(failed.items).toEqual(['image/png: PNG of the failing block'])
  }, 30_000)

  it('shows a notebook block’s last value as a table, and has display() without an import', async () => {
    const items: string[] = []
    let text = ''
    const run = (code: string) =>
      runInSession({
        id: `display-session-${code.length}`,
        lang: 'python',
        code,
        notePath: '/v/Show.md',
        cwd: null,
        timeoutMs: 20_000,
        overrides: {},
        onChunk: (_s, t) => (text += t),
        onPhase: () => {},
        onDisplay: (item) => items.push(`${item.mime}: ${decode(item)}`)
      })
    await run(`${CLASSES.replace('from stone_display import display\n', '')}\nHtml()`)
    await run('display(Svg())\n41 + 1')
    expect(items).toEqual(['text/html: <table><tr><td>1</td></tr></table>', 'image/svg+xml: <svg/>'])
    expect(text).toBe('42\n')
  }, 30_000)

  it('draws a figure a failing block left open under that block, not under the next (decision 642)', async () => {
    const shownUnder: Record<string, string[]> = { failing: [], next: [] }
    const run = (code: string, block: 'failing' | 'next') =>
      runInSession({
        id: 'display-failing-figure',
        lang: 'python',
        code,
        notePath: '/v/Rich.md',
        cwd: null,
        timeoutMs: 20_000,
        overrides: {},
        onChunk: () => {},
        onPhase: () => {},
        onDisplay: (item) => shownUnder[block].push(`${item.mime}: ${decode(item)}`)
      })
    await run(`${FAKE_PYPLOT}\nraise ValueError("after the figure")`, 'failing')
    await run('print("next block")', 'next')
    expect(shownUnder).toEqual({ failing: ['image/png: PNG of the failing block'], next: [] })
  }, 30_000)
})

const matplotlibCheck = spawnSync('python3', ['-c', 'import sys, matplotlib; print(sys.executable)'], { encoding: 'utf8' })
const hasMatplotlib = matplotlibCheck.status === 0
/** A session starts through the login shell, whose PATH may find another python3, so it is named. */
const withMatplotlib = { python: `'${matplotlibCheck.stdout.trim()}' {file}` }
const pngs = (out: string[]): number => out.filter((piece) => piece.startsWith('image/png: \uFFFDPNG')).length

describe.skipIf(!hasMatplotlib)('matplotlib, where python3 has it', () => {
  it('draws each figure into the note on plt.show() and fig.show(), and nothing on savefig alone', async () => {
    expect(pngs(await python('import matplotlib.pyplot as plt\nplt.plot([1, 2])\nplt.show()'))).toBe(1)
    expect(pngs(await python('import matplotlib.pyplot as plt\nfig, ax = plt.subplots()\nfig.show()'))).toBe(1)
    expect(await python('import io, matplotlib.pyplot as plt\nplt.plot([1])\nplt.savefig(io.BytesIO())\nprint("saved")')).toEqual(['saved\n'])
  }, 60_000)

  it('draws the figures a notebook block leaves open, as Jupyter does', async () => {
    const items: string[] = []
    await runInSession({
      id: 'display-figures',
      lang: 'python',
      code: 'import matplotlib.pyplot as plt\nplt.plot([1, 2])\nplt.figure()\nplt.plot([2, 1])\nNone',
      notePath: '/v/Figures.md',
      cwd: null,
      timeoutMs: 30_000,
      overrides: withMatplotlib,
      onChunk: () => {},
      onPhase: () => {},
      onDisplay: (item) => items.push(item.mime)
    })
    expect(items).toEqual(['image/png', 'image/png'])
  }, 60_000)
})
