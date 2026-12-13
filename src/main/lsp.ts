import { spawn, type ChildProcess } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { applyTextEdits, fileUriPath, type LspEdits, type LspPlace, type LspRange, type LspTextEdit, type WorkspaceEdit } from '@shared/lsp-edits'
import { actionsOf, locationsOf, type LspLocation } from '@shared/lsp-replies'
import { fileEditsOf, placesOf } from './lsp-files'
import { CODE_LANGUAGES } from '@shared/code-langs'
import { completionType, diagnosticSeverity, hoverText, signatureParts, type LspCompletion, type LspDiagnostic } from '@shared/lsp-docs'

export type { LspCompletion, LspDiagnostic }
import { FrameReader, encodeFrame } from '@shared/wire-frames'

/**
 * Language servers for the code blocks in notes, spoken to over the Language
 * Server Protocol by hand. One server per vault and language, started the
 * first time a block of that language asks for something, and each note shown
 * to it as a document of its own beside the note (`Note.md.py`) that holds the
 * note's text with everything but that language's blocks blanked out.
 */

/** A server that has not answered by now is busy indexing; the editor should not wait on it. */
const REQUEST_TIMEOUT_MS = 8000

export interface LspDoc {
  vaultPath: string
  langId: string
  command: string
  notePath: string
  /** Which block of its language the text holds, for a language with no notebook (decision 514); null for all. */
  part?: number | null
  /** The note as the server sees it: see `serverDocs`. */
  text: string
}

interface Position {
  line: number
  character: number
}

interface Message {
  id?: number | string
  method?: string
  params?: unknown
  result?: unknown
  error?: { message: string }
}

interface Server {
  child: ChildProcess
  pending: Map<number, { resolve: (value: unknown) => void; timer: NodeJS.Timeout }>
  nextId: number
  ready: Promise<boolean>
  docs: Map<string, { version: number; text: string }>
  dead: boolean
  /** Set when it has answered `initialize`: one that exits before then is not started again (decision 156). */
  started: boolean
  /** Set when Stone has asked it to leave, so its exit is no failure. */
  leaving: boolean
  ended: Promise<unknown>
  /** Edits the server asks Stone to make while one of its commands runs, gathered to be made together. */
  collecting: WorkspaceEdit[] | null
}

/** A fix as LSP sends it: a command, or an action with an edit, a command, or data to ask for its edit with. */
interface Fix {
  title: string
  command?: string | { command: string; arguments?: unknown[] }
  arguments?: unknown[]
  edit?: WorkspaceEdit
  data?: unknown
}

export class LanguageServers {
  private servers = new Map<string, Server>()
  /** Commands that could not be started, so the user is told once rather than on every keystroke. */
  private failed = new Set<string>()
  /** Which note and language each document stands for, to send its problems to the right place. */
  private owners = new Map<string, { notePath: string; langId: string; part: number | null }>()
  /** The problems last reported for each document, as the server sent them, for asking it for fixes. */
  private reported = new Map<string, RawDiagnostic[]>()

  constructor(
    private events: {
      diagnostics: (notePath: string, langId: string, items: LspDiagnostic[], part: number | null) => void
      problem: (langId: string, message: string) => void
    }
  ) {}

  async sync(doc: LspDoc): Promise<void> {
    await this.open(doc)
  }

  async complete(doc: LspDoc, at: Position): Promise<LspCompletion[]> {
    const reply = (await this.ask(doc, 'textDocument/completion', at)) as
      | { items?: CompletionItem[] }
      | CompletionItem[]
      | null
    const items = Array.isArray(reply) ? reply : (reply?.items ?? [])
    return items.map((item) => ({
      label: item.label,
      type: completionType(item.kind),
      detail: item.detail,
      insert: item.insertText ?? item.textEdit?.newText ?? item.label
    }))
  }

  async hover(doc: LspDoc, at: Position): Promise<string | null> {
    return hoverText((await this.ask(doc, 'textDocument/hover', at)) as Parameters<typeof hoverText>[0])
  }

  async signature(doc: LspDoc, at: Position): Promise<ReturnType<typeof signatureParts>> {
    return signatureParts((await this.ask(doc, 'textDocument/signatureHelp', at)) as Parameters<typeof signatureParts>[0])
  }

  async definition(doc: LspDoc, at: Position): Promise<LspPlace[]> {
    return this.placesOf(doc, locationsOf((await this.ask(doc, 'textDocument/definition', at)) as Parameters<typeof locationsOf>[0]))
  }

  async references(doc: LspDoc, at: Position): Promise<LspPlace[]> {
    const reply = await this.ask(doc, 'textDocument/references', at, { context: { includeDeclaration: true } })
    return this.placesOf(doc, locationsOf(reply as LspLocation[] | null))
  }

  async rename(doc: LspDoc, at: Position, newName: string): Promise<LspEdits> {
    const reply = await this.ask(doc, 'textDocument/rename', at, { newName })
    return fileEditsOf(reply as WorkspaceEdit | null, doc.vaultPath, (uri) => this.seen(uri))
  }

  /** The fixes for a range, telling the server which of the problems it reported are there. */
  async codeActions(doc: LspDoc, range: LspRange): Promise<{ title: string; action: unknown }[]> {
    const opened = await this.open(doc)
    if (!opened) return []
    const diagnostics = (this.reported.get(opened.uri) ?? []).filter(
      (problem) => problem.range.start.line <= range.end.line && problem.range.end.line >= range.start.line
    )
    const reply = await this.request(opened.server, 'textDocument/codeAction', { textDocument: { uri: opened.uri }, range, context: { diagnostics, triggerKind: 1 } })
    return actionsOf(Array.isArray(reply) ? (reply as Fix[]) : null)
  }

  /**
   * The edits a fix makes: its own, the ones the server gives when asked for
   * them, and the ones it asks Stone to make while its command runs.
   */
  async runAction(doc: LspDoc, action: unknown): Promise<LspEdits> {
    const opened = await this.open(doc)
    if (!opened) return { files: [], skipped: 0 }
    const { server } = opened
    let fix = action as Fix
    if (!fix.edit && !fix.command && fix.data !== undefined) fix = ((await this.request(server, 'codeAction/resolve', fix)) as Fix | null) ?? fix
    const edits: WorkspaceEdit[] = fix.edit ? [fix.edit] : []
    const command = typeof fix.command === 'string' ? { command: fix.command, arguments: fix.arguments } : fix.command
    if (command) {
      server.collecting = edits
      await this.request(server, 'workspace/executeCommand', command)
      server.collecting = null
    }
    const all = edits.map((edit) => fileEditsOf(edit, doc.vaultPath, (uri) => this.seen(uri)))
    return { files: all.flatMap((one) => one.files), skipped: all.reduce((sum, one) => sum + one.skipped, 0) }
  }

  /**
   * A block's code formatted by the server, shown to it as a document of its
   * own: the note's blanked-out copy would have the server tidy the blank
   * lines between blocks too.
   */
  async format(doc: LspDoc, code: string): Promise<string | null> {
    const server = this.serverFor(doc)
    if (!server || !(await server.ready)) return null
    const uri = this.copyUri(doc, '.format')
    this.notify(server, 'textDocument/didOpen', { textDocument: { uri, languageId: doc.langId, version: 1, text: code } })
    const reply = await this.request(server, 'textDocument/formatting', { textDocument: { uri }, options: { tabSize: 4, insertSpaces: true } })
    this.notify(server, 'textDocument/didClose', { textDocument: { uri } })
    return Array.isArray(reply) ? applyTextEdits(code, reply as LspTextEdit[]) : null
  }

  /** Asks each server to leave, and stops the ones that have not within half a second. */
  async stopAll(): Promise<void> {
    const all = [...this.servers.values()]
    this.servers.clear()
    await Promise.all(
      all.map(async (server) => {
        if (server.dead) return
        server.leaving = true
        await Promise.race([this.request(server, 'shutdown', null), delay(500)])
        this.notify(server, 'exit', null)
        const timer = setTimeout(() => server.child.kill(), 500)
        await server.ended
        clearTimeout(timer)
      })
    )
  }

  private async ask(doc: LspDoc, method: string, position: Position, extra: object = {}): Promise<unknown> {
    const opened = await this.open(doc)
    if (!opened) return null
    return await this.request(opened.server, method, { textDocument: { uri: opened.uri }, position, ...extra })
  }

  /** The text a server was last shown for a document, if any was. */
  private seen(uri: string): string | null {
    for (const server of this.servers.values()) {
      const known = server.docs.get(uri)
      if (known) return known.text
    }
    return null
  }

  private async placesOf(doc: LspDoc, locations: LspLocation[]): Promise<LspPlace[]> {
    return placesOf(locations, doc.vaultPath, async (uri) => {
      const absPath = fileUriPath(uri)
      return this.seen(uri) ?? (absPath === null ? null : await readFile(absPath, 'utf8').catch(() => null))
    })
  }

  private copyUri(doc: LspDoc, suffix = ''): string {
    const ext = CODE_LANGUAGES.find((language) => language.id === doc.langId)?.ext ?? doc.langId
    // A block's own copy is numbered, `Plan.md.2.c`, so two C programs in a note are two files (decision 514).
    const part = doc.part ? `.${doc.part}` : ''
    return pathToFileURL(path.join(doc.vaultPath, `${doc.notePath}${part}${suffix}.${ext}`)).href
  }

  /** Starts the server if need be and shows it the note's current text; null when there is no server. */
  private async open(doc: LspDoc): Promise<{ server: Server; uri: string } | null> {
    const server = this.serverFor(doc)
    if (!server || !(await server.ready)) return null
    const uri = this.copyUri(doc)
    this.owners.set(uri, { notePath: doc.notePath, langId: doc.langId, part: doc.part ?? null })
    const known = server.docs.get(uri)
    if (!known) {
      server.docs.set(uri, { version: 1, text: doc.text })
      this.notify(server, 'textDocument/didOpen', { textDocument: { uri, languageId: doc.langId, version: 1, text: doc.text } })
    } else if (known.text !== doc.text) {
      const version = known.version + 1
      server.docs.set(uri, { version, text: doc.text })
      this.notify(server, 'textDocument/didChange', { textDocument: { uri, version }, contentChanges: [{ text: doc.text }] })
    }
    return { server, uri }
  }

  private serverFor(doc: LspDoc): Server | null {
    const key = `${doc.vaultPath}\0${doc.langId}\0${doc.command}`
    if (this.failed.has(key)) return null
    const running = this.servers.get(key)
    if (running && !running.dead) return running

    // Through the login shell, as code blocks run: that is where nvm, pyenv
    // and the rest put the servers a developer has installed.
    const shell = process.env.SHELL ?? '/bin/sh'
    const child = spawn(shell, ['-lc', `exec ${doc.command}`], { cwd: doc.vaultPath, stdio: ['pipe', 'pipe', 'pipe'] })
    const server: Server = { child, pending: new Map(), nextId: 1, ready: Promise.resolve(false), docs: new Map(), dead: false, started: false, leaving: false, ended: Promise.resolve(), collecting: null }
    this.servers.set(key, server)

    const reader = new FrameReader()
    child.stdout?.on('data', (chunk: Buffer) => {
      for (const message of reader.push(chunk) as Message[]) this.receive(server, message)
    })
    child.stderr?.on('data', () => undefined)
    child.stdin?.on('error', () => undefined)
    const ended = new Promise<number | null>((resolve) => {
      child.on('error', () => resolve(127))
      child.on('exit', (code) => resolve(code))
    })
    server.ended = ended
    void ended.then((code) => {
      server.dead = true
      for (const { resolve, timer } of server.pending.values()) {
        clearTimeout(timer)
        resolve(null)
      }
      server.pending.clear()
      if (this.servers.get(key) === server) this.servers.delete(key)
      const name = doc.command.trim().split(/\s+/)[0]
      if (code === 127) {
        this.failed.add(key)
        this.events.problem(doc.langId, `${name} was not found, so ${doc.langId} blocks have no language server. Install it, or set its command in Settings, under Code.`)
      } else if (!server.started && !server.leaving) {
        // Started again on every key, a server that cannot start ran a new copy each time, and said nothing.
        this.failed.add(key)
        const how = code === null ? '' : ` (exit code ${code})`
        this.events.problem(doc.langId, `${name} stopped as soon as it started${how}, so ${doc.langId} blocks have no language server. Check its command in Settings, under Code.`)
      }
    })

    const rootUri = pathToFileURL(doc.vaultPath).href
    server.ready = Promise.race([
      this.request(server, 'initialize', {
        processId: process.pid,
        rootUri,
        workspaceFolders: [{ uri: rootUri, name: path.basename(doc.vaultPath) }],
        capabilities: {
          textDocument: {
            synchronization: { didSave: false },
            completion: { completionItem: { snippetSupport: false } },
            hover: { contentFormat: ['markdown', 'plaintext'] },
            signatureHelp: { signatureInformation: { parameterInformation: { labelOffsetSupport: true } } },
            publishDiagnostics: {},
            definition: { linkSupport: true },
            references: {},
            rename: { prepareSupport: false },
            codeAction: {
              codeActionLiteralSupport: {
                codeActionKind: { valueSet: ['', 'quickfix', 'refactor', 'refactor.extract', 'refactor.inline', 'refactor.rewrite', 'source', 'source.organizeImports'] }
              },
              isPreferredSupport: true,
              disabledSupport: true,
              dataSupport: true,
              resolveSupport: { properties: ['edit'] }
            },
            formatting: {}
          },
          workspace: { configuration: true, applyEdit: true, workspaceEdit: { documentChanges: true }, executeCommand: {} }
        }
      }).then((reply) => {
        if (reply === null) return false
        server.started = true
        this.notify(server, 'initialized', {})
        return true
      }),
      ended.then(() => false)
    ])
    return server
  }

  private receive(server: Server, message: Message): void {
    if (message.method && message.id !== undefined) {
      // The server asking the client: its settings, or leave to register or show progress.
      const items = (message.params as { items?: unknown[] } | undefined)?.items
      let result: unknown = message.method === 'workspace/configuration' ? (items ?? []).map(() => null) : null
      if (message.method === 'workspace/applyEdit') {
        // Only while a fix's command runs; at any other time nobody asked for an edit.
        server.collecting?.push((message.params as { edit: WorkspaceEdit }).edit)
        result = { applied: server.collecting !== null }
      }
      this.write(server, { jsonrpc: '2.0', id: message.id, result })
    } else if (message.method === 'textDocument/publishDiagnostics') {
      const params = message.params as { uri: string; diagnostics: RawDiagnostic[] }
      this.reported.set(params.uri, params.diagnostics)
      const owner = this.owners.get(params.uri)
      if (owner) this.events.diagnostics(owner.notePath, owner.langId, params.diagnostics.map(toDiagnostic), owner.part)
    } else if (typeof message.id === 'number') {
      const waiting = server.pending.get(message.id)
      if (!waiting) return
      server.pending.delete(message.id)
      clearTimeout(waiting.timer)
      waiting.resolve(message.error ? null : (message.result ?? null))
    }
  }

  private request(server: Server, method: string, params: unknown): Promise<unknown> {
    if (server.dead) return Promise.resolve(null)
    const id = server.nextId++
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        server.pending.delete(id)
        resolve(null)
      }, REQUEST_TIMEOUT_MS)
      server.pending.set(id, { resolve, timer })
      this.write(server, { jsonrpc: '2.0', id, method, params })
    })
  }

  private notify(server: Server, method: string, params: unknown): void {
    this.write(server, { jsonrpc: '2.0', method, params })
  }

  private write(server: Server, message: unknown): void {
    if (!server.dead) server.child.stdin?.write(encodeFrame(message))
  }
}

const delay = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

interface CompletionItem {
  label: string
  kind?: number
  detail?: string
  insertText?: string
  textEdit?: { newText: string }
}

interface RawDiagnostic {
  range: { start: Position; end: Position }
  severity?: number
  message: string
}

function toDiagnostic(raw: RawDiagnostic): LspDiagnostic {
  return {
    line: raw.range.start.line,
    from: raw.range.start.character,
    toLine: raw.range.end.line,
    to: raw.range.end.character,
    severity: diagnosticSeverity(raw.severity),
    message: raw.message
  }
}
