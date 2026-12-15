/**
 * A program's output reaches its block as it prints, not when it ends (decision 645). Most languages hold standard
 * output in a buffer when it is a pipe rather than a terminal, so a block showed nothing until its program ended, and
 * a crash lost what it had printed. Python is told by `PYTHONUNBUFFERED`; Rust, Go, Java, Node and PHP already write
 * a line at a time. These are the rest.
 */

/** Where the helper files are that Ruby and Perl are asked to load. */
export interface LineHelpers {
  rubyFile: string
  perlDir: string
}

const joined = (ours: string, theirs: string | undefined, between: string): string =>
  theirs ? `${ours}${between}${theirs}` : ours

/** What a language's environment needs, in front of what the user already set. */
export function lineByLineEnv(
  langId: string,
  helpers: LineHelpers,
  env: Record<string, string | undefined>,
  delimiter: string
): Record<string, string> {
  if (langId === 'ruby') return { RUBYOPT: joined(`-r${helpers.rubyFile}`, env.RUBYOPT, ' ') }
  if (langId === 'perl') {
    return {
      PERL5LIB: joined(helpers.perlDir, env.PERL5LIB, delimiter),
      PERL5OPT: joined('-MStoneSync', env.PERL5OPT, ' ')
    }
  }
  // Lua runs one LUA_INIT, so a user's own is left to run in place of this one.
  if (langId === 'lua' && !env.LUA_INIT && !Object.keys(env).some((name) => name.startsWith('LUA_INIT_'))) {
    return { LUA_INIT: "io.stdout:setvbuf('line')" }
  }
  return {}
}

/**
 * A C or C++ block with a line ahead of it that sends its standard output a line at a time, as a terminal would, and
 * `#line 1` after it so the compiler numbers the block's own lines from 1.
 */
export function lineBuffered(langId: 'c' | 'cpp', code: string): string {
  const [header, call] =
    langId === 'c'
      ? ['<stdio.h>', 'setvbuf(stdout, NULL, _IOLBF, 0)']
      : ['<cstdio>', 'std::setvbuf(stdout, nullptr, _IOLBF, 0)']
  const setUp = `__attribute__((constructor)) static void stone_line_buffered(void) { ${call}; }`
  return `#include ${header}\n${setUp}\n#line 1\n${code}`
}
