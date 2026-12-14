/**
 * A note exported as HTML shows its maths set, as the editor and print do (PROGRESS.md decision 554, the third audit's
 * editor 16). The page held `<span class="md-math" data-tex="…">x^2 + y^2 = z^2</span>` and no KaTeX, so a browser
 * showed the TeX source. It is now MathML, which the browser draws itself.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, writeVault } from './ctl'

const { dir, vault } = newSession()
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-export-math-'))

beforeAll(() => {
  writeVault(vault, {
    'Math.md': '# Math\n\nInline $x^2 + y^2 = z^2$ here.\n\n$$\n\\int_0^1 x\\,dx = \\frac{1}{2}\n$$\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(out, { recursive: true, force: true })
})

describe('maths in a note exported as HTML (third audit, editor 16)', () => {
  it('is set as MathML, inline and displayed, its source kept only as the annotation', () => {
    const file = path.join(out, 'Math.html')
    ok(dir, 'dialogs', '--answer', JSON.stringify(file))
    expect(ok(dir, 'eval', "window.stone.exporter.html('Math.md')").value).toBe(file)
    const body = fs.readFileSync(file, 'utf8').split('<body>')[1]
    expect(body.match(/<math\b/g)).toHaveLength(2)
    expect(body).toContain('<math xmlns="http://www.w3.org/1998/Math/MathML" display="block">')
    expect(body).toContain('<mfrac><mn>1</mn><mn>2</mn></mfrac>')
    // The TeX is in the page once per equation besides its `data-tex`: inside `<annotation>`, which no browser draws.
    const shown = body.replace(/<annotation[\s\S]*?<\/annotation>/g, '').replace(/data-tex="[^"]*"/g, '')
    expect(shown).not.toContain('x^2')
    expect(shown).not.toContain('\\frac')
  })
})
