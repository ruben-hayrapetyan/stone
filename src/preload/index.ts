import type { Move } from '@shared/path-move'
import type { MatchSpan } from '@shared/replace-one'
import type { SessionVariable } from '@shared/variables'
import type { LspCompletion, LspDiagnostic } from '@shared/lsp-docs'
import type { ChangeCounts, LspEdits, LspFileEdit, LspPlace } from '@shared/lsp-edits'
import type { VariableRow } from '@shared/debug-lines'
import type { NoteProblems } from '@shared/problems'
import type { DisplayItem } from '@shared/display-protocol'
import type { BranchState } from '@shared/git'

type DebugEventPayload = { id: string } & (
  | { kind: 'paused'; fileLine: number | null; frame: string; variables: VariableRow[] }
  | { kind: 'running' }
  | { kind: 'output'; text: string }
  | { kind: 'ended'; error: string | null }
)

/** One of a note's documents (`serverDocs`); `part` names a block of a language with no notebook (decision 514). */
type LspSync = { notePath: string; langId: string; part: number | null; text: string }
type LspRequest = LspSync & { line: number; character: number }
type LspProblems = { notePath: string; langId: string; part: number | null; items: LspDiagnostic[] }
import { contextBridge, ipcRenderer } from 'electron'
import type { BlockOutput } from '@shared/output-html'
import type {
  CanvasData,
  CanvasFile,
  CaptureAction,
  LibraryDoc,
  LibraryFolder,
  LoadedPlugin,
  PluginCommand,
  ClaudeActivity,
  ClaudeMode,
  ClaudeRunResult,
  ClaudeStatus,
  Backup,
  CloudTarget,
  CodeRunResult,
  CodeRunPhase,
  CodeSessionInfo,
  Comment,
  GraphData,
  Mention,
  Note,
  NoteMeta,
  Priority,
  PropertyDef,
  RelationEdge,
  SearchHit,
  SearchOptions,
  Settings,
  Snapshot,
  Task,
  TaskStatus,
  TrashEntry,
  TrashPreview,
  ThemeInfo,
  VaultEvent,
  VaultChanges,
  VaultStats,
  ReplaceChange,
  ReplaceCount
} from '@shared/types'
import type { FolderContents } from '@shared/folder-contents'

type Reply<T> = { ok: true; data: T } | { ok: false; error: string }

/** Unwrap the main-process envelope: success returns data, failure throws. */
async function call<T>(channel: string, ...args: unknown[]): Promise<T> {
  const reply = (await ipcRenderer.invoke(channel, ...args)) as Reply<T>
  if (!reply.ok) throw new Error(reply.error)
  return reply.data
}

export type CloudTargetWithAdvice = CloudTarget & { advice: string[] }

const api = {
  /** True only in a window opened for `stone-ctl`, which then installs its control bridge. */
  control: process.argv.includes('--stone-control'),
  settings: {
    get: () => call<Settings>('settings:get'),
    set: (patch: Partial<Settings>) => call<Settings>('settings:set', patch),
    /** What was wrong with settings.json when it was read, or null. */
    problem: () => call<string | null>('settings:problem'),
    /** What is wrong with this vault's own settings file, or null. */
    vaultProblem: () => call<string | null>('settings:vaultProblem'),
    /** The settings this vault's own file sets, which a change writes there. */
    vaultKeys: () => call<string[]>('settings:vaultKeys'),
    /** The app's settings file, or the vault's, made empty if it is not there yet. */
    file: (which: 'app' | 'vault') => call<string>('settings:files', which),
    forgetRecentVault: (vaultPath: string) => call<string[]>('settings:forgetRecentVault', vaultPath),
    /** A vault's own settings file changed on disk. */
    onChanged: (handler: (change: { vaultPath: string; problem: string | null }) => void) => {
      const listener = (_e: unknown, value: { vaultPath: string; problem: string | null }): void => handler(value)
      ipcRenderer.on('settings:changed', listener)
      return (): void => {
        ipcRenderer.removeListener('settings:changed', listener)
      }
    }
  },

  /** The tabs and splits this window's vault had open. */
  layout: {
    get: () => call<unknown>('layout:get'),
    set: (layout: unknown) => call<void>('layout:set', layout)
  },
  vault: {
    cloudTargets: () => call<CloudTargetWithAdvice[]>('vault:cloudTargets'),
    choose: () => call<string | null>('vault:choose'),
    /** `create` for a folder Stone suggested making; without it a missing folder is an error rather than a new empty vault. */
    open: (vaultPath: string, create?: boolean) => call<{ vaultPath: string; stats: VaultStats }>('vault:open', vaultPath, create === true),
    /** What this window has open — there can be more than one now. */
    currentPath: () => call<{ vaultPath: string | null; problem: { vaultPath: string; message: string } | null }>('vault:currentPath'),
    reindex: () => call<VaultStats>('vault:reindex'),
    /** The notes and tasks changed since a mark this window was given, or all of them for none (decision 659). */
    changesSince: (mark: number | null) => call<VaultChanges>('vault:changesSince', mark),
    stats: () => call<VaultStats>('vault:stats'),
    graph: () => call<GraphData>('vault:graph'),
    localGraph: (relPath: string, depth?: number) =>
      call<GraphData>('vault:localGraph', relPath, depth),
    tags: () => call<{ tag: string; count: number }[]>('vault:tags'),
    renameTag: (from: string, to: string) => call<{ notes: number }>('tags:rename', from, to),
    properties: () => call<PropertyDef[]>('vault:properties'),
    relations: () => call<RelationEdge[]>('vault:relations'),
    activity: () => call<Record<string, number>>('vault:activity'),
    revealInFolder: (relPath: string) => call<boolean>('vault:revealInFolder', relPath),
    cssSnippets: () => call<{ name: string; css: string }[]>('vault:cssSnippets'),
    pickCssSnippet: () => call<string | null>('vault:pickCssSnippet'),
    themes: () => call<ThemeInfo[]>('vault:themes'),
    /** The vault theme in force, or the one named, for the theme picker's preview. */
    themeCss: (relPath?: string | null) => call<string>('vault:themeCss', relPath),
    onEvent: (handler: (event: VaultEvent) => void) => {
      const listener = (_e: unknown, payload: VaultEvent): void => handler(payload)
      ipcRenderer.on('vault:event', listener)
      return (): void => {
        ipcRenderer.removeListener('vault:event', listener)
      }
    }
  },

  notes: {
    list: () => call<NoteMeta[]>('notes:list'),
    get: (relPath: string) => call<Note | null>('notes:get', relPath),
    hash: (relPath: string) => call<string | null>('notes:hash', relPath),
    convertToUtf8: (relPath: string) => call<void>('notes:convertToUtf8', relPath),
    save: (relPath: string, content: string, expectedHash?: string) =>
      call<{ hash: string }>('notes:save', relPath, content, expectedHash),
    create: (folder: string, title: string, content?: string) =>
      call<{ relPath: string }>('notes:create', folder, title, content),
    remove: (relPath: string) => call<{ ok: boolean; trashed?: string }>('notes:delete', relPath),
    rename: (relPath: string, title: string) => call<{ relPath: string }>('notes:rename', relPath, title),
    backlinks: (relPath: string) => call<NoteMeta[]>('notes:backlinks', relPath),
    mentions: (relPath: string) => call<Mention[]>('notes:mentions', relPath),
    linkedMentions: (relPath: string) => call<Mention[]>('notes:linkedMentions', relPath),
    move: (relPath: string, folder: string) =>
      call<{ relPath: string }>('notes:move', relPath, folder),
    duplicate: (relPath: string) => call<{ relPath: string }>('notes:duplicate', relPath),
    problems: (savedViews: string[]) => call<NoteProblems[]>('notes:problems', savedViews),
    resolveLink: (target: string) =>
      call<{ relPath: string; line: number | null } | null>('notes:resolveLink', target),
    replaceLine: (relPath: string, line: number, text: string) =>
      call<boolean>('notes:replaceLine', relPath, line, text)
  },

  templates: {
    list: () => call<NoteMeta[]>('templates:list'),
    create: (title: string, templateRelPath: string, folder?: string) =>
      call<{ relPath: string }>('templates:create', title, templateRelPath, folder)
  },

  folders: {
    list: () => call<string[]>('folders:list'),
    create: (relPath: string) => call<{ relPath: string }>('folders:create', relPath),
    rename: (relPath: string, name: string) =>
      call<{ relPath: string }>('folders:rename', relPath, name),
    move: (fromRel: string, toRel: string) =>
      call<{ relPath: string }>('folders:move', fromRel, toRel),
    remove: (relPath: string) => call<{ trashed: string | null }>('folders:delete', relPath),
    /** What a folder holds at any depth, notes and other files, for the dialog that trashes it. */
    contents: (relPath: string) => call<FolderContents>('folders:contents', relPath),
    /** Open the note that defines a folder, creating it if there is none yet. */
    note: (relPath: string) => call<{ relPath: string }>('folders:note', relPath)
  },

  trash: {
    list: () => call<TrashEntry[]>('trash:list'),
    restore: (relPath: string) => call<{ relPath: string }>('trash:restore', relPath),
    empty: () => call<number>('trash:empty'),
    preview: (relPath: string) => call<TrashPreview>('trash:preview', relPath)
  },

  git: {
    state: () => call<{ repository: string | null; allowed: boolean; branch: BranchState | null }>('git:state'),
    headText: (relPath: string) => call<string | null>('git:headText', relPath)
  },
  snapshots: {
    list: (relPath: string) => call<Snapshot[]>('snapshots:list', relPath),
    read: (relPath: string, id: string) => call<string | null>('snapshots:read', relPath, id),
    restore: (relPath: string, id: string) =>
      call<{ hash: string }>('snapshots:restore', relPath, id)
  },

  /** Permanent, read-only copies under `.stone/backups`; these never rotate. */
  backups: {
    list: (relPath: string) => call<Backup[]>('backups:list', relPath),
    read: (relPath: string, id: string) => call<string | null>('backups:read', relPath, id),
    restore: (relPath: string, id: string) =>
      call<{ hash: string }>('backups:restore', relPath, id)
  },

  attachments: {
    save: (data: Uint8Array, name: string) =>
      call<{ relPath: string; markdown: string }>('attachments:save', data, name),
    url: (relPath: string) => call<string>('attachments:url', relPath),
    /** `byName` for a file an embed names alone, which main looks for anywhere in the vault (decision 370). */
    open: (relPath: string, byName = false, orElse: string | null = null) =>
      call<boolean>('attachments:open', relPath, byName, orElse),
    pick: () =>
      call<{ added: { relPath: string; markdown: string }[]; failed: { name: string; error: string }[] }>(
        'attachments:pick'
      )
  },

  comments: {
    list: (relPath: string) => call<Comment[]>('comments:list', relPath),
    add: (relPath: string, anchor: string, body: string) =>
      call<Comment>('comments:add', relPath, anchor, body),
    update: (id: string, patch: { body?: string; resolved?: boolean }) =>
      call<Comment | null>('comments:update', id, patch),
    remove: (id: string) => call<boolean>('comments:remove', id),
    /** A vault's comments file changed on disk, by Stone or by a sync. */
    onChanged: (handler: (vaultPath: string) => void) => {
      const listener = (_e: unknown, value: { vaultPath: string }): void => handler(value.vaultPath)
      ipcRenderer.on('comments:changed', listener)
      return (): void => {
        ipcRenderer.removeListener('comments:changed', listener)
      }
    }
  },

  exporter: {
    markdown: (relPath: string) => call<string | null>('export:markdown', relPath),
    /** `outputs` is what the note's blocks showed, carried under them (decision 663). */
    html: (relPath: string, outputs: BlockOutput[] = []) => call<string | null>('export:html', relPath, outputs),
    pdf: (relPath: string, outputs: BlockOutput[] = []) => call<string | null>('export:pdf', relPath, outputs),
    vault: () =>
      call<{ folder: string; count: number; files: number; failed: string[] } | null>('export:vault'),
    reveal: (filePath: string) => call<boolean>('export:reveal', filePath)
  },

  importer: {
    run: (kind: 'notion' | 'evernote' | 'appleNotes' | 'markdown', destination: string) =>
      call<{ imported: number; skipped: number; folder: string; warnings: string[] } | null>(
        'import:run',
        kind,
        destination
      )
  },

  tasks: {
    all: () => call<Task[]>('tasks:all'),
    /** `raw` is the task's line as indexed, by which it is found if typing has moved it (decision 466). */
    setStatus: (relPath: string, line: number, status: TaskStatus, raw?: string) =>
      call<{ repeated: boolean }>('tasks:setStatus', relPath, line, status, raw),
    setDue: (relPath: string, line: number, due: string | null) =>
      call<boolean>('tasks:setDue', relPath, line, due),
    setPriority: (relPath: string, line: number, priority: Priority) =>
      call<boolean>('tasks:setPriority', relPath, line, priority),
    checkReminders: () => call<boolean>('tasks:checkReminders')
  },

  search: {
    query: (query: string, options?: SearchOptions) =>
      call<SearchHit[]>('search:query', query, options),
    /** Why a regular expression can't be searched for, or null (decision 589). */
    problem: (query: string, options: SearchOptions) => call<string | null>('search:problem', query, options),
    replacePlan: (query: string, replacement: string, options?: SearchOptions) =>
      call<ReplaceCount>('search:replacePlan', query, replacement, options),
    previewReplace: (query: string, replacement: string, options: SearchOptions, matched: string[]) =>
      call<string[]>('search:previewReplace', query, replacement, options, matched),
    replaceOne: (relPath: string, span: MatchSpan, query: string, replacement: string, options: SearchOptions) =>
      call<ReplaceChange | null>('search:replaceOne', relPath, span, query, replacement, options),
    replaceInNote: (relPath: string, query: string, replacement: string, options: SearchOptions) =>
      call<ReplaceCount & { changes: ReplaceChange[] }>('search:replaceInNote', relPath, query, replacement, options),
    replaceAll: (query: string, replacement: string, options?: SearchOptions) =>
      call<ReplaceCount & { changes: ReplaceChange[] }>('search:replaceAll', query, replacement, options),
    undoReplace: (changes: ReplaceChange[]) =>
      call<{ restored: number; skipped: string[] }>('search:undoReplace', changes)
  },

  library: {
    list: () => call<LibraryDoc[]>('library:list'),
    scan: () => call<LibraryDoc[]>('library:scan'),
    search: (query: string) =>
      call<{ doc: LibraryDoc; score: number; excerpt: string }[]>('library:search', query),
    text: (id: string) => call<string>('library:text', id),
    url: (absPath: string) => call<string>('library:url', absPath),
    renderUrl: (id: string) => call<string | null>('library:renderUrl', id),
    download: (absPath: string) => call<LibraryDoc[]>('library:download', absPath),
    reveal: (absPath: string) => call<boolean>('library:reveal', absPath),
    openExternally: (absPath: string) => call<boolean>('library:open', absPath),
    addFolder: (mode: 'index' | 'copy') =>
      call<{ folder: LibraryFolder; libraryFolders: LibraryFolder[] } | null>(
        'library:addFolder',
        mode
      ),
    removeFolder: (id: string) => call<LibraryFolder[]>('library:removeFolder', id),
    onScanned: (handler: (docs: LibraryDoc[]) => void) => {
      const listener = (_e: unknown, payload: LibraryDoc[]): void => handler(payload)
      ipcRenderer.on('library:scanned', listener)
      return (): void => {
        ipcRenderer.removeListener('library:scanned', listener)
      }
    }
  },

  canvas: {
    list: () => call<CanvasFile[]>('canvas:list'),
    /** The pictures, PDFs and boards a board takes as cards besides notes (decision 610). */
    cardFiles: () => call<string[]>('canvas:cardFiles'),
    read: (relPath: string) => call<CanvasData>('canvas:read', relPath),
    /** `base` is the board the change was made on, so a change made on disk since is kept (decision 465). */
    write: (relPath: string, data: CanvasData, base?: CanvasData) =>
      call<{ conflictCopy?: string }>('canvas:write', relPath, data, base),
    create: (folder: string, name: string) => call<{ relPath: string }>('canvas:create', folder, name),
    /** Which of the files a board's cards name are not in the vault (decision 585). */
    missing: (files: string[]) => call<string[]>('canvas:missing', files),
    /** Renames or moves a board; the links and cards that show it follow (decision 579). */
    move: (from: string, to: string) => call<{ relPath: string }>('canvas:move', from, to),
    /** Into the vault trash; gives the board's place there, for Undo. */
    remove: (relPath: string) => call<{ trashed: string }>('canvas:delete', relPath)
  },

  plugins: {
    list: () => call<LoadedPlugin[]>('plugins:list'),
    setEnabled: (id: string, enabled: boolean) =>
      call<LoadedPlugin[]>('plugins:setEnabled', id, enabled),
    reload: () => call<LoadedPlugin[]>('plugins:reload'),
    commands: () => call<PluginCommand[]>('plugins:commands'),
    run: (pluginId: string, commandId: string) => call<boolean>('plugins:run', pluginId, commandId),
    onCommands: (handler: (commands: PluginCommand[]) => void) => {
      const listener = (_e: unknown, payload: PluginCommand[]): void => handler(payload)
      ipcRenderer.on('plugins:commands', listener)
      return (): void => {
        ipcRenderer.removeListener('plugins:commands', listener)
      }
    }
  },

  capture: {
    setShortcut: (chord: string | null) => call<{ ok: boolean }>('capture:setShortcut', chord),
    setTray: (enabled: boolean) => call<boolean>('capture:setTray', enabled),
    /** Open a note, jump to today's, or start a new one — arriving from outside the window. */
    onAction: (handler: (action: CaptureAction) => void) => {
      const listener = (_e: unknown, payload: CaptureAction): void => handler(payload)
      ipcRenderer.on('stone:action', listener)
      return (): void => {
        ipcRenderer.removeListener('stone:action', listener)
      }
    }
  },

  /** A paste's HTML as markdown, by the clipper's converter (third audit, editor 15). */
  paste: {
    markdown: (html: string) => call<string>('paste:markdown', html)
  },

  clipper: {
    status: () =>
      call<{ running: boolean; port: number; bookmarklet: string }>('clipper:status'),
    setEnabled: (enabled: boolean) =>
      call<{ running: boolean; bookmarklet: string }>('clipper:setEnabled', enabled),
    regenerateToken: () => call<{ bookmarklet: string }>('clipper:regenerateToken')
  },

  claude: {
    status: () => call<ClaudeStatus>('claude:status'),
    run: (request: {
      id: string
      mode: ClaudeMode
      prompt: string
      context: string | null
      /** Agent mode: the session a follow-up continues. */
      sessionId?: string | null
    }) => call<ClaudeRunResult>('claude:run', request),
    cancel: (id: string) => call<boolean>('claude:cancel', id),
    /** Output so far, for the dialog's live preview. */
    onChunk: (handler: (payload: { id: string; text: string }) => void) => {
      const listener = (_e: unknown, payload: { id: string; text: string }): void => handler(payload)
      ipcRenderer.on('claude:chunk', listener)
      return (): void => {
        ipcRenderer.removeListener('claude:chunk', listener)
      }
    },
    /** Each tool the agent picks up, for the line that says what it is doing. */
    onActivity: (handler: (payload: { id: string; activity: ClaudeActivity }) => void) => {
      const listener = (_e: unknown, payload: { id: string; activity: ClaudeActivity }): void =>
        handler(payload)
      ipcRenderer.on('claude:activity', listener)
      return (): void => {
        ipcRenderer.removeListener('claude:activity', listener)
      }
    }
  },

  /**
   * Running a fenced code block, and the output it prints while it runs.
   *
   * `session` asks for the note's shared session — the notebook behaviour, where
   * a block goes on from the ones above it. Main decides whether this particular
   * block can have it and says so in the result, so the renderer never has to
   * guess.
   */
  /** Language servers for code blocks; every call answers with nothing while they are off. */
  terminal: {
    open: (request: { notePath: string | null; cols: number; rows: number }) => call<{ id: string; name: string }>('terminal:open', request),
    close: (id: string) => call<void>('terminal:close', id),
    write: (id: string, data: string) => ipcRenderer.send('terminal:write', id, data),
    resize: (id: string, cols: number, rows: number) => ipcRenderer.send('terminal:resize', id, cols, rows),
    onData: (handler: (message: { id: string; data: string }) => void) => {
      const listener = (_e: unknown, message: { id: string; data: string }): void => handler(message)
      ipcRenderer.on('terminal:data', listener)
      return () => void ipcRenderer.removeListener('terminal:data', listener)
    },
    onExit: (handler: (message: { id: string; code: number }) => void) => {
      const listener = (_e: unknown, message: { id: string; code: number }): void => handler(message)
      ipcRenderer.on('terminal:exit', listener)
      return () => void ipcRenderer.removeListener('terminal:exit', listener)
    }
  },
  lsp: {
    sync: (request: LspSync) => call<void>('lsp:sync', request),
    complete: (request: LspRequest) => call<LspCompletion[] | null>('lsp:complete', request),
    hover: (request: LspRequest) => call<string | null>('lsp:hover', request),
    signature: (request: LspRequest) => call<{ before: string; active: string; after: string } | null>('lsp:signature', request),
    definition: (request: LspRequest) => call<LspPlace[]>('lsp:definition', request),
    references: (request: LspRequest) => call<LspPlace[]>('lsp:references', request),
    rename: (request: LspRequest & { newName: string }) => call<LspEdits>('lsp:rename', request),
    codeActions: (request: LspRequest) => call<{ title: string; action: unknown }[]>('lsp:codeActions', request),
    runAction: (request: LspRequest & { action: unknown }) => call<LspEdits>('lsp:runAction', request),
    format: (request: { notePath: string; langId: string; code: string }) => call<string | null>('lsp:format', request),
    applyElsewhere: (request: { langId: string; files: LspFileEdit[] }) => call<ChangeCounts>('lsp:applyElsewhere', request),
    onDiagnostics: (handler: (payload: LspProblems) => void) => {
      const listener = (_e: unknown, payload: LspProblems): void => handler(payload)
      ipcRenderer.on('lsp:diagnostics', listener)
      return () => void ipcRenderer.removeListener('lsp:diagnostics', listener)
    },
    onProblem: (handler: (payload: { langId: string; message: string }) => void) => {
      const listener = (_e: unknown, payload: { langId: string; message: string }): void => handler(payload)
      ipcRenderer.on('lsp:problem', listener)
      return () => void ipcRenderer.removeListener('lsp:problem', listener)
    }
  },

  /** Debugging one code block at a time under a debug adapter. */
  debug: {
    start: (request: { id: string; notePath: string; langId: string; code: string; breakpoints: number[] }) => call<void>('debug:start', request),
    control: (request: { id: string; action: 'continue' | 'next' | 'stepIn' | 'stepOut' | 'stop' }) => call<void>('debug:control', request),
    onEvent: (handler: (event: DebugEventPayload) => void) => {
      const listener = (_e: unknown, event: DebugEventPayload): void => handler(event)
      ipcRenderer.on('debug:event', listener)
      return () => void ipcRenderer.removeListener('debug:event', listener)
    }
  },

  /** Code, data and plain-text files, named by absolute path; main checks each one. */
  files: {
    list: () => call<string[]>('files:list'),
    read: (file: string) => call<string>('files:read', file),
    /** `base` is the text the typing was made on, so a change made on disk since is kept (decision 464). */
    write: (file: string, text: string, base?: string) =>
      call<{ conflictCopy?: string }>('files:write', file, text, base)
  },

  code: {
    run: (request: {
      id: string
      lang: string
      code: string
      notePath: string | null
      session: boolean
    }) => call<CodeRunResult>('code:run', request),
    cancel: (id: string) => call<boolean>('code:cancel', id),
    input: (id: string, text: string | null) => call<boolean>('code:input', id, text),
    /** Throws a note's sessions away; the next block starts from nothing. */
    restartSession: (notePath: string, langId: string | null) =>
      call<boolean>('code:session:restart', { notePath, langId }),
    sessions: () => call<CodeSessionInfo[]>('code:sessions'),
    /** A note or folder moved: its notes' sessions go with it. */
    moveSessions: (move: Move) => call<void>('code:sessions:move', move),
    /** What a note's session holds now, or null when it has none or cannot say. */
    variables: (notePath: string, langId: string) => call<SessionVariable[] | null>('code:variables', { notePath, langId }),
    /** A block's code run through the formatter set for its language. */
    format: (request: { lang: string; code: string; notePath: string | null }) => call<string>('code:format', request),
    onSessions: (handler: (sessions: CodeSessionInfo[]) => void) => {
      const listener = (_e: unknown, payload: CodeSessionInfo[]): void => handler(payload)
      ipcRenderer.on('code:sessions', listener)
      return (): void => {
        ipcRenderer.removeListener('code:sessions', listener)
      }
    },
    /** Where a run has got to before it has printed anything. */
    onPhase: (handler: (payload: CodeRunPhase) => void) => {
      const listener = (_e: unknown, payload: CodeRunPhase): void => handler(payload)
      ipcRenderer.on('code:phase', listener)
      return (): void => {
        ipcRenderer.removeListener('code:phase', listener)
      }
    },
    onChunk: (handler: (payload: { id: string; stream: 'out' | 'err' | 'in'; text: string }) => void) => {
      const listener = (
        _e: unknown,
        payload: { id: string; stream: 'out' | 'err'; text: string }
      ): void => handler(payload)
      ipcRenderer.on('code:chunk', listener)
      return (): void => {
        ipcRenderer.removeListener('code:chunk', listener)
      }
    },
    onDisplay: (handler: (payload: { id: string; item: DisplayItem }) => void) => {
      const listener = (_e: unknown, payload: { id: string; item: DisplayItem }): void => handler(payload)
      ipcRenderer.on('code:display', listener)
      return (): void => {
        ipcRenderer.removeListener('code:display', listener)
      }
    },
    /**
     * Run a Java block and hand back the `boxes` source for the objects it
     * left behind. One shot, and slow enough to be worth a status line: it
     * compiles the block and runs it before it can draw anything.
     *
     * `prelude` is the note's earlier blocks. The drawer needs a JShell of its
     * own and so cannot join the note's session, and a block that uses what an
     * earlier one declared has to be given it back.
     */
    javaObjects: (request: { code: string; prelude: string[]; notePath: string | null }) =>
      call<string>('java:objects', request)
  },

  shell: {
    openExternal: (url: string) => call<boolean>('app:openExternal', url)
  },

  window: {
    minimize: () => call<boolean>('window:minimize'),
    toggleMaximize: () => call<boolean>('window:toggleMaximize'),
    close: () => call<boolean>('window:close'),
    setFullScreen: (on: boolean) => call<boolean>('window:setFullScreen', on),
    isMaximized: () => call<boolean>('window:isMaximized'),
    onMaximizeChange: (handler: (maximized: boolean) => void) => {
      const listener = (_e: unknown, value: boolean): void => handler(value)
      ipcRenderer.on('window:maximized', listener)
      return (): void => {
        ipcRenderer.removeListener('window:maximized', listener)
      }
    }
  },

  updates: {
    check: () => call<unknown>('update:check'),
    state: () => call<unknown>('update:state'),
    onState: (handler: (state: unknown) => void) => {
      const listener = (_e: unknown, value: unknown): void => handler(value)
      ipcRenderer.on('update:state', listener)
      return (): void => {
        ipcRenderer.removeListener('update:state', listener)
      }
    }
  },

  menu: {
    /** The renderer's command registry, so main can build a menu from it. */
    publish: (commands: { id: string; label: string; accelerator?: string; enabled: boolean }[]) =>
      ipcRenderer.send('menu:commands', commands),
    /** Commands for what is being right-clicked, which main adds to the native menu it opens for it (decision 605). */
    offerInContextMenu: (commands: { id: string; label: string }[]) =>
      ipcRenderer.send('menu:context-commands', commands),
    onInvoke: (handler: (id: string) => void) => {
      const listener = (_e: unknown, id: string): void => handler(id)
      ipcRenderer.on('menu:invoke', listener)
      return (): void => {
        ipcRenderer.removeListener('menu:invoke', listener)
      }
    }
  },

  dialog: {
    /** Ask before something hard to take back; true when the person confirmed. */
    confirm: (options: { message: string; detail?: string; confirmLabel: string }) => call<boolean>('dialog:confirm', options)
  },

  app: {
    /** Main asks for a flush before it lets the quit through. */
    onFlush: (handler: () => void | Promise<void>) => {
      const listener = (): void => {
        void Promise.resolve(handler()).finally(() => ipcRenderer.send('app:flushed'))
      }
      ipcRenderer.on('app:flush', listener)
      return (): void => {
        ipcRenderer.removeListener('app:flush', listener)
      }
    },
    /** Why this page was reloaded, if it was brought back after a crash; asked once at boot. */
    takeCrashNotice: () => call<string | null>('app:takeCrashNotice'),
    /** A new window, independent of this one — blank, or straight to a folder. */
    newWindow: (vaultPath: string | null) => call<boolean>('app:newWindow', vaultPath)
  },

  theme: {
    /** Fires only while the theme is `system` and the OS crosses light/dark. */
    onChange: (handler: (theme: 'dark' | 'light') => void) => {
      const listener = (_e: unknown, value: 'dark' | 'light'): void => handler(value)
      ipcRenderer.on('theme:changed', listener)
      return (): void => {
        ipcRenderer.removeListener('theme:changed', listener)
      }
    }
  },

  platform: process.platform as NodeJS.Platform
}

export type StoneApi = typeof api

/**
 * Paint the right theme on the very first frame.
 *
 * The renderer used to ship `<html data-theme="dark">` hardcoded and correct
 * itself once the store had booted, so every light-theme user watched the app
 * flash dark on launch. The usual fix — an inline script in the head — is
 * rightly forbidden by the CSP (`script-src 'self'`), and loosening it for a
 * cosmetic fix would be a bad trade. The preload runs before any page script
 * and can ask main synchronously, so it does.
 */
function applyInitialTheme(): void {
  let theme = 'dark'
  try {
    theme = ipcRenderer.sendSync('theme:resolved') as string
  } catch {
    // A failed hint is a cosmetic problem; the store corrects it on boot.
  }
  const stamp = (): void => {
    if (document.documentElement) document.documentElement.dataset.theme = theme
  }
  stamp()
  // `documentElement` is normally already there, but not guaranteed this early.
  if (!document.documentElement) {
    document.addEventListener('DOMContentLoaded', stamp, { once: true })
  }
}

applyInitialTheme()

contextBridge.exposeInMainWorld('stone', api)
