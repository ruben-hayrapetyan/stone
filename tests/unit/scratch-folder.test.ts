/**
 * What a block run on its own prints, with the scratch folder it was written to taken out of the paths in it
 * (PROGRESS.md decision 687, the fourth audit's figures-outputs 18). A traceback named
 * `/var/folders/…/stone-run-gtjsYd/main.py`, a file removed when the run ends.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { withoutScratchFolder } from '../../src/shared/scratch-folder'

const SCRATCH = '/var/folders/x1/T/stone-run-ab12'

describe('withoutScratchFolder', () => {
  it('leaves the file’s own name where its path was', () => {
    const traceback = `  File "${SCRATCH}/main.py", line 3, in <module>\n    f(1)\n`
    expect(withoutScratchFolder(traceback, [SCRATCH], '/')).toBe('  File "main.py", line 3, in <module>\n    f(1)\n')
  })

  it('takes out every mention, as a compiler’s errors and notes each name the file', () => {
    const errors = `${SCRATCH}/main.c:3:5: error: expected ';'\n${SCRATCH}/main.c:1:1: note: here\n`
    const shown = "main.c:3:5: error: expected ';'\nmain.c:1:1: note: here\n"
    expect(withoutScratchFolder(errors, [SCRATCH], '/')).toBe(shown)
  })

  it('takes out the folder as the system resolves it too, the longer first', () => {
    const resolved = `/private${SCRATCH}`
    const text = `${resolved}/main.go:4 and ${SCRATCH}/main.go:5`
    expect(withoutScratchFolder(text, [SCRATCH, resolved], '/')).toBe('main.go:4 and main.go:5')
  })

  it('leaves a folder whose name only starts the same', () => {
    expect(withoutScratchFolder(`${SCRATCH}9/main.py`, [SCRATCH], '/')).toBe(`${SCRATCH}9/main.py`)
  })

  it('reads Windows paths with their own separator', () => {
    const folder = 'C:\\Users\\a\\AppData\\Local\\Temp\\stone-run-ab12'
    expect(withoutScratchFolder(`  File "${folder}\\main.py", line 2`, [folder], '\\')).toBe('  File "main.py", line 2')
  })
})

describe('withoutScratchFolder, for any text', () => {
  it('leaves text that does not mention the folder as it is', () => {
    fc.assert(
      fc.property(fc.string(), (text) => {
        fc.pre(!text.includes(`${SCRATCH}/`))
        expect(withoutScratchFolder(text, [SCRATCH], '/')).toBe(text)
      })
    )
  })

  it('never leaves the folder in front of a file', () => {
    const piece = fc.string().filter((text) => !text.includes('stone-run'))
    fc.assert(
      fc.property(fc.array(piece, { minLength: 1, maxLength: 5 }), (pieces) => {
        const text = pieces.join(`${SCRATCH}/`)
        expect(withoutScratchFolder(text, [SCRATCH], '/')).toBe(pieces.join(''))
      })
    )
  })
})
