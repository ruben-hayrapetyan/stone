/**
 * Programs other than Python show their output as they print it, and keep it when they crash (PROGRESS.md decision
 * 645, the fourth audit's figures-outputs 8). Real interpreters, each run only where it is installed.
 */
import { spawnSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { runCode } from '../../src/main/run-code'

const has = (command: string): boolean => spawnSync('sh', ['-c', `command -v ${command}`]).status === 0

interface Heard {
  stream: string
  text: string
  at: number
}

/** A block run on its own, with each piece of output and when it came. */
async function run(lang: string, code: string): Promise<{ heard: Heard[]; endedAt: number; code: number | null }> {
  const heard: Heard[] = []
  const result = await runCode({
    id: `line-by-line-${lang}-${code.length}`,
    lang,
    code,
    cwd: null,
    timeoutMs: 60_000,
    overrides: {},
    host: null,
    onChunk: (stream, text) => heard.push({ stream, text, at: Date.now() }),
    onDisplay: () => {}
  })
  return { heard, endedAt: Date.now(), code: result.code }
}

describe.skipIf(!has('ruby'))('Ruby (decision 645)', () => {
  it('shows a line as it is printed, not when the program ends', async () => {
    const { heard, endedAt } = await run('ruby', 'puts "tick"\nsleep 1.5\nputs "tock"')
    const tick = heard.find((piece) => piece.text.includes('tick'))
    expect(tick).toBeDefined()
    expect(endedAt - tick!.at).toBeGreaterThan(1000)
  }, 30_000)

  it('shows what it printed before its error, in that order', async () => {
    const { heard } = await run('ruby', 'puts "start"\nnil.length')
    const start = heard.findIndex((piece) => piece.stream === 'out' && piece.text.includes('start'))
    const error = heard.findIndex((piece) => piece.stream === 'err' && piece.text.includes('NoMethodError'))
    expect(start).toBeGreaterThan(-1)
    expect(error).toBeGreaterThan(start)
  }, 30_000)
})

describe.skipIf(!has('perl'))('Perl (decision 645)', () => {
  it('shows a line as it is printed, not when the program ends', async () => {
    const { heard, endedAt } = await run('perl', 'print "tick\\n";\nsleep 2;\nprint "tock\\n";')
    const tick = heard.find((piece) => piece.text.includes('tick'))
    expect(tick).toBeDefined()
    expect(endedAt - tick!.at).toBeGreaterThan(1000)
  }, 30_000)
})

describe.skipIf(!has('cc'))('C (decision 645)', () => {
  it('keeps the line a program printed before it crashed', async () => {
    const crash = [
      '#include <stdio.h>',
      'int main(void) {',
      '  printf("got this far\\n");',
      '  volatile int *p = 0;',
      '  *p = 1;',
      '}'
    ].join('\n')
    const { heard, code } = await run('c', crash)
    const printed = heard.filter((piece) => piece.stream === 'out').map((piece) => piece.text)
    expect(printed.join('')).toContain('got this far')
    expect(code).not.toBe(0)
  }, 60_000)

  it('names the block’s own line in a compiler error', async () => {
    const { heard } = await run('c', 'int main(void) {\n  return undefined_name;\n}\n')
    expect(heard.map((piece) => piece.text).join('')).toMatch(/main\.c:2:\d+: error/)
  }, 60_000)
})

describe.skipIf(!has('c++'))('C++ (decision 645)', () => {
  it('compiles and prints with the line ahead of the block', async () => {
    const { heard, code } = await run('cpp', '#include <iostream>\nint main() {\n  std::cout << "from c++" << "\\n";\n}\n')
    expect(heard.map((piece) => piece.text).join('')).toContain('from c++')
    expect(code).toBe(0)
  }, 60_000)
})
