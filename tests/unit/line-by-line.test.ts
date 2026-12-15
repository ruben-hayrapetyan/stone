import { describe, expect, it } from 'vitest'
import { lineBuffered, lineByLineEnv } from '../../src/shared/line-by-line'

const helpers = { rubyFile: '/h/stone_sync.rb', perlDir: '/h' }

describe('lineByLineEnv', () => {
  it('has Ruby load a file that flushes each line', () => {
    expect(lineByLineEnv('ruby', helpers, {}, ':')).toEqual({ RUBYOPT: '-r/h/stone_sync.rb' })
  })

  it('keeps the Ruby options the user set', () => {
    expect(lineByLineEnv('ruby', helpers, { RUBYOPT: '-w' }, ':')).toEqual({ RUBYOPT: '-r/h/stone_sync.rb -w' })
  })

  it('has Perl load a module that flushes each line, in front of the user’s own library path and options', () => {
    expect(lineByLineEnv('perl', helpers, {}, ':')).toEqual({ PERL5LIB: '/h', PERL5OPT: '-MStoneSync' })
    expect(lineByLineEnv('perl', helpers, { PERL5LIB: '/mine', PERL5OPT: '-w' }, ';')).toEqual({
      PERL5LIB: '/h;/mine',
      PERL5OPT: '-MStoneSync -w'
    })
  })

  it('has Lua buffer a line at a time, unless the user starts Lua their own way', () => {
    expect(lineByLineEnv('lua', helpers, {}, ':')).toEqual({ LUA_INIT: "io.stdout:setvbuf('line')" })
    expect(lineByLineEnv('lua', helpers, { LUA_INIT: '@init.lua' }, ':')).toEqual({})
    expect(lineByLineEnv('lua', helpers, { LUA_INIT_5_4: 'x = 1' }, ':')).toEqual({})
  })

  it('adds nothing for a language whose output already goes a line at a time', () => {
    expect(lineByLineEnv('python', helpers, {}, ':')).toEqual({})
    expect(lineByLineEnv('rust', helpers, {}, ':')).toEqual({})
  })
})

describe('lineBuffered', () => {
  it('puts a line ahead of a C block that sends its output a line at a time, its lines still numbered from 1', () => {
    const text = lineBuffered('c', 'int main(void) { return 0; }')
    expect(text).toContain('#include <stdio.h>')
    expect(text).toContain('setvbuf(stdout, NULL, _IOLBF, 0)')
    expect(text.endsWith('\n#line 1\nint main(void) { return 0; }')).toBe(true)
  })

  it('does the same for C++ with its own header', () => {
    const text = lineBuffered('cpp', 'int main() {}')
    expect(text).toContain('#include <cstdio>')
    expect(text).toContain('std::setvbuf(stdout, nullptr, _IOLBF, 0)')
    expect(text.endsWith('\n#line 1\nint main() {}')).toBe(true)
  })
})
