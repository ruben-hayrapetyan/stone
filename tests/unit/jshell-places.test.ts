import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  anchorExpression,
  anchorOf,
  couldBeAnchor,
  placeBlock,
  placeFrames,
  snippetStarts,
  type SnippetPlaces
} from '../../src/shared/jshell-places'

/** Each statement here is one snippet in jshell 25's own `/list` of this text, starting on the lines below. */
const SPLIT_BY_JSHELL = [
  '/*',
  ' a long comment',
  '*/',
  'int a = 1;',
  'int i = 0;',
  'do { i++; } while (i < 3);',
  'if (a > 0) System.out.println("p"); else System.out.println("n");',
  'Runnable r = () -> {',
  '  System.out.println("r");',
  '};',
  'Object o = new Object() {',
  '  public String toString() { return "o"; }',
  '}.toString();',
  'String tb = """',
  '  a { b ; c',
  '  """;',
  "char ch = '{';",
  'int sw = switch (a) { case 1 -> 2; default -> { yield 3; } };',
  'int f(int n) {',
  '  return n * 2;',
  '}',
  'try { int z = 1 / 0; } catch (Exception e) { System.out.println("c"); } finally { System.out.println("f"); }',
  'for (int k = 0; k < 1; k++) { a += k; }',
  '@SuppressWarnings("x") int ann = 3;',
  'int[] arr = {1, 2};',
  'String s = "x;}"; // tail comment { ;'
].join('\n')

describe('snippetStarts', () => {
  it('starts a snippet at each statement, as jshell splits a block', () => {
    expect(snippetStarts('String s = null;\nint n = 2;\ns.length();')).toEqual([1, 2, 3])
  })

  it('keeps a declaration with a body, and a statement that goes on past a brace or a semicolon, whole', () => {
    expect(snippetStarts(SPLIT_BY_JSHELL)).toEqual([4, 5, 6, 7, 8, 11, 14, 17, 18, 19, 22, 23, 24, 25, 26])
  })

  it('skips the blank lines and comments in front of a snippet, which jshell leaves out of it', () => {
    expect(snippetStarts('// first\n\n/* and\n more */\nint b = 2;')).toEqual([5])
  })

  it('starts two snippets on one line that holds two statements', () => {
    expect(snippetStarts('int x = 1; int y = 2;')).toEqual([1, 1])
  })

  it('reads a do without braces on to its while', () => {
    expect(snippetStarts('int i = 0;\ndo i++;\nwhile (i < 3);\nint j = i;')).toEqual([1, 2, 4])
  })

  it('reads an array made and indexed at once as one statement', () => {
    expect(snippetStarts('int first = new int[]{1, 2}[0];\nint next = 1;')).toEqual([1, 2])
  })

  it('reads quotes and apostrophes escaped inside a string or a character as part of it', () => {
    expect(snippetStarts('String q = "say \\"hi;\\" {";\nchar c = \'\\\'\';\nint after = 1;')).toEqual([1, 2, 3])
  })

  it('ends the last snippet at the end of the block, written without its semicolon', () => {
    expect(snippetStarts('int a = 1;\na + 1')).toEqual([1, 2])
  })

  it('finds none in a block of comments and blank lines', () => {
    expect(snippetStarts('\n// nothing\n/* here */\n')).toEqual([])
  })

  it('reads a comment left open, or a string left open, to the end', () => {
    expect(snippetStarts('int a = 1;\n/* open')).toEqual([1])
    expect(snippetStarts('String s = "open\nint b = 2;')).toEqual([1])
  })
})

describe('placeFrames', () => {
  const places: SnippetPlaces = new Map()
  placeBlock(places, 8, '1', 'class Box {\n  int get() {\n    String s = null;\n    return s.length();\n  }\n}')
  placeBlock(places, 9, '2', 'int a = 1;\nBox b = new Box();\n\nb.get();')

  it('names each frame by the block it is in and the line in that block, as a Java file’s frames are named', () => {
    expect(placeFrames('|        at Box.get (#8:4)\n|        at (#11:1)\n', places)).toBe(
      '|        at Box.get (<block 1>:4)\n|        at (<block 2>:4)\n'
    )
  })

  it('leaves a frame it has no place for as jshell wrote it', () => {
    expect(placeFrames('|        at (#40:2)', places)).toBe('|        at (#40:2)')
  })

  it('names a variable by its own name, not the class jshell wraps it in', () => {
    expect(placeFrames('because "REPL.$JShell$11.s" is null', places)).toBe('because "s" is null')
  })

  it('places a block run again at its new snippets, leaving the old ones where they were', () => {
    const again: SnippetPlaces = new Map()
    placeBlock(again, 3, '1', 'int a = 1;')
    placeBlock(again, 4, '2', 'int a = 1;\nint b = 2;')
    expect([...again.entries()]).toEqual([
      [3, { label: '1', line: 1 }],
      [4, { label: '2', line: 1 }],
      [5, { label: '2', line: 2 }]
    ])
  })
})

describe('the anchor', () => {
  it('is an expression whose echo names the snippet it is', () => {
    expect(anchorExpression('N1')).toBe('"N1:SNIPPET"')
    expect(anchorOf('$12 ==> "N1:SNIPPET"', 'N1')).toBe(12)
  })

  it('is not another expression’s echo, or another session’s anchor', () => {
    expect(anchorOf('$12 ==> "hello"', 'N1')).toBeNull()
    expect(anchorOf('$12 ==> "N2:SNIPPET"', 'N1')).toBeNull()
    expect(anchorOf('hello', 'N1')).toBeNull()
  })

  it('may still be the start of a line that has not ended', () => {
    expect(couldBeAnchor('$', 'N1')).toBe(true)
    expect(couldBeAnchor('$12', 'N1')).toBe(true)
    expect(couldBeAnchor('$12 ==> "N1:SN', 'N1')).toBe(true)
    expect(couldBeAnchor('$12 ==> 3', 'N1')).toBe(false)
    expect(couldBeAnchor('$x', 'N1')).toBe(false)
    expect(couldBeAnchor('price', 'N1')).toBe(false)
  })
})

describe('snippetStarts, for any block of statements and the blank lines and comments between them', () => {
  const STATEMENTS = [
    'int a = 1;',
    'if (a > 0) {\n  a++;\n} else {\n  a--;\n}',
    'class C {\n  int f() { return 1; }\n}',
    'Runnable r = () -> {\n};',
    'String t = "x;}{";',
    'do { a++; } while (a < 3);',
    'try {\n  a = 1 / 0;\n} catch (Exception e) {\n}',
    'int[] xs = {1, 2};'
  ]
  const BETWEEN = ['\n', '\n\n', '\n// note ;\n', '\n/* note {\n */\n']

  it('starts a snippet on the first line of each statement', () => {
    const piece = fc.tuple(fc.constantFrom(...STATEMENTS), fc.constantFrom(...BETWEEN))
    fc.assert(
      fc.property(fc.array(piece, { minLength: 1, maxLength: 8 }), (pieces) => {
        let code = ''
        const lines: number[] = []
        for (const [statement, between] of pieces) {
          lines.push(code.split('\n').length)
          code += statement + between
        }
        expect(snippetStarts(code)).toEqual(lines)
      })
    )
  })
})
