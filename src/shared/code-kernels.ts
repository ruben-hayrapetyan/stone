/**
 * Sessions: the languages whose blocks can go on from one another.
 *
 * A note is a notebook when its blocks share one running process per language,
 * so the fourth block can use what the second declared without the second being
 * run again. That is the whole of the idea, and all of the difficulty is in
 * knowing when a block is *finished* — a pipe has no end, so something in the
 * session has to say so.
 *
 * Every kernel here therefore answers the same two questions: what starts the
 * process, and what a block turns into on the wire so that a marker line comes
 * back after it. Two markers, in fact, one down each stream, which is what
 * makes a block's output its own: without one on stderr, a traceback written
 * just before the block ended could arrive after the next block had started and
 * be shown under it.
 *
 * There are two shapes of kernel:
 *
 *   A *driver* is a small program written here and run by the language's own
 *   interpreter, so a user who has told Settings to run Python with `pyenv
 *   exec python` gets that interpreter for their session too. It reads blocks
 *   off its standard input, runs them against one long-lived scope, and prints
 *   the markers itself — which means it also reports whether the block threw,
 *   and can echo the value of a trailing expression the way a notebook does.
 *
 *   A *REPL* is a session the language already ships. Java is the one that
 *   matters, and jshell is genuinely good at this: it holds declarations across
 *   snippets, which is exactly the thing being asked for.
 *
 * A block that cannot join a session — a Java block with a package declaration,
 * or one whose braces do not balance — is not an error. `reject` says why, and
 * the block runs on its own through the one-shot runner instead.
 */

import { JAVA_MARKERS, javaComplete, javaEntryCall, javaShape } from './code-langs'
import { anchorExpression } from './jshell-places'

/** What a block becomes before it is written to the session. */
export interface KernelCell {
  code: string
  /** Something the user should know about how it was run. */
  note: string | null
}

export interface CodeKernel {
  /** The language id, as `CODE_LANGUAGES` spells it. */
  id: string
  /**
   * A program written into the session's scratch directory and handed to the
   * language's own runner, with the nonce as its one argument.
   */
  driver?: { name: string; source: string }
  /** A session the language ships. `{nonce}` is substituted. */
  repl?: string
  replWindows?: string
  /** Written before any block; everything it prints up to the marker is dropped. */
  prologue?: (nonce: string) => string
  /** Prepares a block — Java's entry-point call is the only one that does anything. */
  prepare?: (code: string) => KernelCell
  /** The block, plus whatever makes the markers come back after it. */
  /** `label` is what the block is called in what it prints: the number its chip shows. */
  wire: (code: string, nonce: string, label: string) => string
  /**
   * Whether an interrupt stops a block without taking the session with it. A
   * driver catches it and carries on; jshell, reading from a pipe rather than a
   * terminal, does not hear it at all, so stopping a Java block means starting
   * the session over.
   */
  interruptible: boolean
  /** Which stream a line of session output belongs on, when the process is vague about it. */
  classify?: (line: string) => 'out' | 'err'
  /** Whether a block failed, for a session that reports no status of its own. */
  failed?: (text: string) => boolean
  /** Why this block cannot join the session, or null when it can. */
  reject?: (code: string) => string | null
  /**
   * Whether the driver reads each block's standard input from a named pipe, whose path is its second argument
   * (decision 516). Without the path it reads nothing, as before.
   */
  pipesInput?: boolean
  /**
   * Whether each block is sent behind an anchor whose echo says which number its first snippet gets, by which the
   * session names the frames of an error by block and line, as jshell does not (decision 649).
   */
  placesSnippets?: boolean
}

// ------------------------------------------------------------------- drivers

/**
 * Python.
 *
 * `exec` against one dictionary is the whole of the state-keeping. The rest is
 * notebook manners: a block ending in a bare expression has its value printed,
 * a block that raises prints the traceback and says so without the session
 * dying, and `sys.stdin` asks the note for each line: the request is a marker
 * line on stdout, and the answer comes back on the protocol pipe as one JSON
 * string, or null for the end of input, so a block's `input()` can never eat
 * the next block off the pipe.
 */
const PYTHON_DRIVER = `import ast, io, json, linecache, sys, traceback

NONCE = sys.argv[1]
END = NONCE + ":END"
protocol = sys.stdin


class Asking(io.TextIOBase):
    def __init__(self):
        self.ended = False

    def readable(self):
        return True

    def readline(self, size=-1):
        if self.ended:
            return ""
        sys.stderr.flush()
        sys.stdout.write("\\n" + NONCE + ":INPUT\\n")
        sys.stdout.flush()
        answer = json.loads(protocol.readline() or "null")
        if answer is None:
            self.ended = True
            return ""
        return answer

    def read(self, size=-1):
        parts = []
        while True:
            line = self.readline()
            if not line:
                return "".join(parts)
            parts.append(line)


sys.stdin = Asking()
try:
    from stone_display import display, rich, show_open_figures
except Exception:
    display = print
    rich = lambda value: False
    show_open_figures = lambda: None
scope = {"__name__": "__main__", "display": display}
buf = []
n = 0


def run(src, where):
    # Kept where a traceback looks for a file's lines, so it shows the block's line under each of its frames, as
    # Jupyter does (decision 687); the block has no file to read them from.
    linecache.cache[where] = (len(src), None, src.splitlines(True), where)
    block = ast.parse(src, where)
    if block.body and isinstance(block.body[-1], ast.Expr):
        head = ast.Module(body=block.body[:-1], type_ignores=[])
        exec(compile(head, where, "exec"), scope)
        tail = ast.Expression(body=block.body[-1].value)
        value = eval(compile(tail, where, "eval"), scope)
        if value is not None and not rich(value):
            sys.stdout.write(repr(value) + "\\n")
    else:
        exec(compile(block, where, "exec"), scope)


def print_from_block(error):
    # The frames above the block's own are this driver's, which say nothing about the block (decision 169).
    frames = error.__traceback__
    while frames is not None and not frames.tb_frame.f_code.co_filename.startswith("<block"):
        frames = frames.tb_next
    # So are those below them where the block called into it, as input() waiting for the note's answer: a block
    # stopped there showed the driver's readline (decision 592).
    driver = print_from_block.__code__.co_filename
    below = frames
    while below is not None and below.tb_next is not None:
        if below.tb_next.tb_frame.f_code.co_filename == driver:
            below.tb_next = None
        else:
            below = below.tb_next
    traceback.print_exception(type(error), error, frames)


for line in protocol:
    marker = line.rstrip("\\n")
    if marker != END and not marker.startswith(END + " "):
        buf.append(line)
        continue
    src = "".join(buf)
    buf = []
    n += 1
    status = "0"
    sys.stdin.ended = False
    try:
        run(src, "<block " + (marker[len(END) + 1:] or str(n)) + ">")
    except SystemExit as stop:
        # sys.exit ends the block as it would end the program, its code or message kept (decision 166).
        if stop.code not in (None, 0):
            if not isinstance(stop.code, int):
                sys.stderr.write(str(stop.code) + "\\n")
            status = str(stop.code) if isinstance(stop.code, int) else "1"
    except BaseException as error:
        print_from_block(error)
        status = "1"
    # A block's figures are drawn under it when it ends, failed or not, as Jupyter's are; left open, they were
    # drawn under the next block to run (decision 642).
    try:
        show_open_figures()
    except BaseException as error:
        print_from_block(error)
        status = "1"
    sys.stdout.flush()
    sys.stderr.write("\\n" + NONCE + "\\n")
    sys.stderr.flush()
    sys.stdout.write("\\n" + NONCE + " " + status + "\\n")
    sys.stdout.flush()
`

/**
 * JavaScript.
 *
 * One `vm` context is what carries state: V8 keeps a global lexical scope per
 * context, so a `const` declared by one block is still there for the next,
 * which plain `eval` in a fresh scope would not give. The completion value of
 * the block is printed when there is one, and awaited first when it is a
 * promise, so a block ending in a `fetch` shows what it fetched.
 */
const NODE_DRIVER = `import vm from 'node:vm'
import { createRequire } from 'node:module'
import { inspect } from 'node:util'

const nonce = process.argv[2]
const end = nonce + ':END'
// A block ends at its marker line, which carries the block's number, with a newline in front whether or not the
// block ended with one.
const closing = new RegExp('\\n' + end + ' ([^\\n]*)\\n')
const require = createRequire(process.cwd() + '/block.mjs')

const scope = { require, console, process, Buffer, URL, TextEncoder, TextDecoder, fetch, setTimeout, clearTimeout, setInterval, clearInterval, queueMicrotask, structuredClone }
scope.global = scope
scope.globalThis = scope
const context = vm.createContext(scope, { name: 'stone-notebook' })

let buf = ''
// The block's number as its chip shows it, from its marker.
let n = ''

// Blocks run as Chrome's console runs what is typed into it, in V8's REPL mode, so a block that declares a const,
// a let or a class can be run again and await works at its top (decision 157). Node offers that mode only through
// its inspector; built without one, blocks run as scripts.
const HAND = Symbol.for('stone.hand')
let handed
Object.defineProperty(scope, HAND, { value: (value) => { handed = value } })
const repl = await openRepl()

async function openRepl() {
  try {
    const { Session } = await import('node:inspector')
    const session = new Session()
    session.connect()
    const post = (method, params) =>
      new Promise((resolve, reject) => session.post(method, params, (err, reply) => (err ? reject(err) : resolve(reply))))
    let ids = null
    session.on('Runtime.executionContextCreated', ({ params }) => {
      if (!ids && params.context.name === 'stone-notebook') ids = { id: params.context.id, unique: params.context.uniqueId }
    })
    await post('Runtime.enable')
    // Left on, every console.log would also be sent to this session.
    await post('Runtime.disable')
    return ids && { post, ids }
  } catch {
    return null
  }
}

/** The value a remote object stands for, handed back through the context, since the inspector only describes it. */
async function valueOf(remote) {
  if (remote.type === 'undefined') return undefined
  const arg = remote.objectId ? { objectId: remote.objectId } : 'unserializableValue' in remote ? { unserializableValue: remote.unserializableValue } : { value: remote.value }
  handed = undefined
  await repl.post('Runtime.callFunctionOn', {
    functionDeclaration: 'function (value) { globalThis[Symbol.for("stone.hand")](value) }',
    executionContextId: repl.ids.id,
    arguments: [arg]
  })
  return handed
}

async function run(src) {
  if (!repl) {
    const value = vm.runInContext(src, context, { filename: '<block ' + n + '>' })
    const settled = value && typeof value.then === 'function' ? await value : value
    if (settled !== undefined) console.log(inspect(settled, { colors: false, depth: 4 }))
    return
  }
  const reply = await repl.post('Runtime.evaluate', {
    expression: src + '\\n//# sourceURL=stone-block-' + n,
    uniqueContextId: repl.ids.unique,
    replMode: true,
    awaitPromise: true,
    objectGroup: 'stone'
  })
  try {
    if (reply.exceptionDetails) {
      const thrown = await valueOf(reply.exceptionDetails.exception ?? { type: 'undefined' })
      throw { thrown, details: reply.exceptionDetails }
    }
    const value = await valueOf(reply.result)
    if (value !== undefined) console.log(inspect(value, { colors: false, depth: 4 }))
  } finally {
    await repl.post('Runtime.releaseObjectGroup', { objectGroup: 'stone' })
  }
}

/**
 * What a failed block writes: the line it failed on with a caret, as Node shows an error in a script, then the
 * error with its own frames and not Stone's.
 */
function shown(err, src) {
  if (!err || !('details' in err)) return err && err.stack ? err.stack : String(err)
  const { thrown, details } = err
  const text = thrown && thrown.stack ? String(thrown.stack) : String(thrown)
  const lines = text.split('\\n')
  const ours = lines.findIndex((line) => line.includes('(node:inspector') || line.includes(import.meta.url))
  const kept = (ours === -1 ? lines : lines.slice(0, ours)).join('\\n').replace(/stone-block-(\\d+)/g, '<block $1>')
  // Where it went wrong in this block: the first frame, or for a block that would not compile, which has none,
  // the place the inspector gives.
  const frame = new RegExp('<block ' + n + '>:(\\\\d+):(\\\\d+)').exec(kept.split('\\n').find((line) => /^\\s+at /.test(line)) ?? '')
  const compiled = Boolean(thrown) && thrown.name === 'SyntaxError' && !/^\\s+at /m.test(kept)
  const found = frame ? Number(frame[1]) - 1 : compiled ? details.lineNumber : null
  if (found === null) return kept
  // A block that ends too soon fails on the line after it, which names it for the inspector: point past its end.
  const written = src.split('\\n')
  const line = Math.min(found, written.length - 1)
  const column = found > line ? written[line].length : frame ? Number(frame[2]) - 1 : details.columnNumber
  return '<block ' + n + '>:' + (line + 1) + '\\n' + written[line] + '\\n' + ' '.repeat(column) + '^\\n\\n' + kept
}

async function finish(src, label) {
  n = label
  let status = '0'
  try {
    await run(src)
  } catch (err) {
    process.stderr.write(shown(err, src) + '\\n')
    status = '1'
  }
  process.stderr.write('\\n' + nonce + '\\n')
  process.stdout.write('\\n' + nonce + ' ' + status + '\\n')
}

// Blocks are run one at a time and in order: stdin is paused while one runs,
// so a slow block cannot have the next one start underneath it.
process.stdin.setEncoding('utf8')
let queue = Promise.resolve()
process.stdin.on('data', (chunk) => {
  buf += chunk
  for (let found = closing.exec(buf); found; found = closing.exec(buf)) {
    const src = buf.slice(0, found.index)
    const label = found[1]
    buf = buf.slice(found.index + found[0].length)
    queue = queue.then(() => finish(src, label))
  }
})
`

/**
 * The shells, which need no help keeping state — a variable set by one block is
 * still set for the next, and so is the working directory — but do need their
 * blocks kept off the pipe the session is fed down: without that, a block containing `cat` would swallow every
 * block after it. A block reads from a named pipe of its own instead, which Stone writes what is typed to, made
 * fresh after every block so nothing typed for one is left for the next; given no pipe, it reads nothing
 * (decision 516). The line saying the pipe is open comes once it is, so Stone ends the input only after that.
 * The exit status is kept under a name of Stone's: zsh keeps `status` read-only and would not start the driver
 * (decision 151).
 *
 * Stop's interrupt reaches the shell too, which, running no prompt, ended with the block, and the note's variables
 * with it (third audit, files-search 8). A block is now run by sourcing a file that evaluates it, so the interrupt can
 * `return` from that file: the block stops where it is and the session carries on. Sourced rather than called, as a
 * `declare` in a function is local to it; and the interrupt is ignored between blocks, where `return` has nothing to
 * return from and bash 3.2 and zsh would end.
 */
const SHELL_DRIVER = `NONCE="$1"
IN="$2"
buf=""
STONE_RUN="\${0%[/\\\\]*}/stone-block.sh"
printf 'eval "$buf"\\n' > "$STONE_RUN"
trap '' INT
while IFS= read -r line; do
  if [ "$line" = "$NONCE:END" ]; then
    trap 'return 130' INT
    if [ -n "$IN" ] && [ -p "$IN" ]; then
      { printf '\\n%s:LISTEN\\n' "$NONCE"; . "$STONE_RUN"; } < "$IN"
    else
      . "$STONE_RUN" < /dev/null
    fi
    stone_status=$?
    trap '' INT
    buf=""
    if [ -n "$IN" ]; then
      rm -f "$IN"
      mkfifo "$IN" 2>/dev/null
    fi
    printf '\\n%s\\n' "$NONCE" >&2
    printf '\\n%s %s\\n' "$NONCE" "$stone_status"
  else
    buf="$buf$line
"
  fi
done
`

/** The marker pair a driver's own protocol is closed with. */
function driverCell(code: string, nonce: string): string {
  // A trailing newline before the terminator, so a block whose last line has no
  // newline of its own does not run into it.
  return `${code}\n${nonce}:END\n`
}

/**
 * A marker carrying the block's number, which its tracebacks name the block by: Python's (decision 169) and Node's,
 * which counted blocks itself, the session's start among them, and named the block its chip calls [2] `<block 3>`
 * (decision 686).
 */
function numberedCell(code: string, nonce: string, label: string): string {
  return `${code}\n${nonce}:END ${label}\n`
}

// ---------------------------------------------------------------------- java

/**
 * What a Java block turns into for jshell.
 *
 * jshell declares what it is handed and runs what it is asked to, so a block
 * that is a whole program — a class with a `main`, which is most of a page of
 * Java notes — needs the call appending or it prints nothing at all. What is
 * appended is said out loud in the block's status line, because a `main` that
 * ran when the user did not write the call is otherwise a small mystery.
 */
function javaPrepare(code: string): KernelCell {
  const call = javaEntryCall(code)
  if (!call) return { code, note: null }
  return { code: `${code}\n${call}`, note: `Called ${call.replace(/;$/, '')}` }
}

function javaReject(code: string): string | null {
  const shape = javaShape(code)
  if (shape.packageName) {
    return `jshell has no packages, so this block ran on its own. Drop the \`package ${shape.packageName};\` line to share the note's session.`
  }
  if (!javaComplete(code)) {
    return 'The block’s brackets do not balance, so it ran on its own rather than leaving the session waiting for the rest of it.'
  }
  return null
}

export const CODE_KERNELS: CodeKernel[] = [
  {
    id: 'python',
    driver: { name: 'stone-session.py', source: PYTHON_DRIVER },
    wire: numberedCell,
    interruptible: true
  },
  {
    id: 'javascript',
    driver: { name: 'stone-session.mjs', source: NODE_DRIVER },
    wire: numberedCell,
    // A synchronous loop never yields, so the signal handler would never run.
    interruptible: false
  },
  {
    id: 'bash',
    driver: { name: 'stone-session.sh', source: SHELL_DRIVER },
    wire: driverCell,
    interruptible: true,
    pipesInput: true
  },
  {
    id: 'zsh',
    driver: { name: 'stone-session.sh', source: SHELL_DRIVER },
    wire: driverCell,
    interruptible: true,
    pipesInput: true
  },
  {
    id: 'java',
    // No `-` argument: given one, jshell reads standard input as a *script*,
    // and a script neither echoes the value of an expression nor accepts the
    // feedback settings below. Left off, the same pipe is a session.
    repl: 'jshell --execution local',
    /**
     * jshell's own chatter, turned off.
     *
     * A feedback mode cannot be edited in place — the four it ships are
     * read-only — so one is copied from `concise`, which shows the value of an
     * expression but stays quiet about declarations, and given an empty prompt.
     * What is left on stdout is the block's own output and, prefixed with a
     * bar, its diagnostics. `System.in` is emptied for the same reason the
     * Python driver empties it: a block that reads it would otherwise be read
     * the next block.
     *
     * The marker annotations come last, once the session has gone quiet, so
     * that declaring them says nothing. Once per session rather than once per
     * block: redeclaring a type in a live jshell replaces it and resets what
     * depended on it, which in a notebook is the state the notebook is for.
     */
    prologue: () =>
      [
        '/set mode stone concise -quiet',
        '/set prompt stone "" ""',
        '/set feedback stone',
        'System.setIn(java.io.InputStream.nullInputStream());',
        JAVA_MARKERS
      ].join('\n') + '\n',
    prepare: javaPrepare,
    // The anchor first, so that the block's first snippet is the one after it (decision 649).
    wire: (code, nonce) =>
      [
        anchorExpression(nonce),
        code,
        `System.out.print("\\n${nonce} \\n");`,
        `System.err.print("\\n${nonce}\\n");`,
        ''
      ].join('\n'),
    interruptible: false,
    // In this mode a leading bar is jshell speaking rather than the block, and
    // it only ever speaks to report a problem.
    classify: (line) => (line.startsWith('|') ? 'err' : 'out'),
    failed: (text) => /^\|\s+(Error|Exception)/m.test(text),
    reject: javaReject,
    placesSnippets: true
  }
]

const BY_ID = new Map(CODE_KERNELS.map((kernel) => [kernel.id, kernel]))

/** The kernel for a language, or null when its blocks each run on their own. */
export function kernelFor(languageId: string): CodeKernel | null {
  return BY_ID.get(languageId) ?? null
}

/**
 * Whether a note's blocks share a session, given the vault's setting and the
 * note's own `notebook:` key. The note wins, so one page of loose snippets can
 * sit in a vault of notebooks.
 */
export function notebookMode(setting: boolean, frontmatter: string | null): boolean {
  if (frontmatter === null) return setting
  return !/^(false|no|off|0)$/i.test(frontmatter.trim())
}
