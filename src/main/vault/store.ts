import { EventEmitter } from 'node:events'
import { existsSync, type Stats } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import chokidar, { type FSWatcher } from 'chokidar'
import MiniSearch from 'minisearch'
import type {
  Backup,
  GraphData,
  GraphEdge,
  GraphNode,
  Mention,
  Note,
  NoteMeta,
  PropertyDef,
  RelationEdge,
  ReplaceChange,
  ReplaceCount,
  SearchHit,
  SearchMatch,
  SearchOptions,
  Snapshot,
  Task,
  TrashEntry,
  TrashPreview,
  VaultChanges,
  VaultEvent,
  VaultStats
} from '@shared/types'
import { byPlace, byRecent } from '@shared/vault-order'
import type { FolderContents } from '@shared/folder-contents'
import { embedKind, type AssetPlace } from '@shared/attachments'
import { markdownPath } from '@shared/markdown-link'
import { headingIndex, splitTarget } from '@shared/sections'
import { linkLines } from '@shared/link-lines'
import { buildLinkIndex, nameKey, resolveName } from '@shared/link-index'
import { countTags, isWithinTag, renameTagIn } from '@shared/note-tags'
import type { NoteProblems } from '@shared/problems'
import { ProblemsCache } from './problems-cache'
import { ChangeLog } from './change-log'
import { rewriteLinks } from '@shared/link-rewrite'
import { movedCard, retargetCards } from '@shared/canvas-retarget'
import { listCanvases, readCanvas, writeCanvas } from '../canvas'
import { RESERVED_KEYS, inferProperties, relationTargets } from '@shared/properties'
import { folderDefinedBy, folderNotePath, homeFolder } from '@shared/folder-note'
import { parseNote, type ParsedNote } from './parse'
import { fewAtATime } from '@shared/few-at-a-time'
import {
  carryHistory,
  appendLine,
  assertInsideVault,
  ensureDir,
  exists,
  hashContent,
  isSameEntry,
  insideFolder,
  listBackups,
  listFolders,
  listSnapshots,
  movePath,
  readBackup,
  readNote,
  readNoteMarked,
  convertNoteToUtf8,
  readSnapshot,
  sanitizeFilename,
  saveAttachment,
  spelledOnDisk,
  toAbsPath,
  toRelPath,
  uniquePath,
  walkMarkdown,
  writeBackup,
  writeNoteAtomic,
  writeSnapshot
} from './fs'
import { FilesByName, walkFiles } from './files-by-name'
import { isCaseAlias } from './case-alias'
import { skippedInVault } from './skip-list'
import {
  emptyTrash,
  folderContents,
  listTrash,
  previewTrashed,
  restoreFromTrash,
  trashFile,
  trashFolder,
  trashNote
} from './trash'
import { countMatches, replaceIn, undoable } from './replace'
import { replaceMatchAt, replacementFor, type MatchSpan } from '@shared/replace-one'
import { lineMatches } from '@shared/search-lines'
import { RegexSearches } from './regex-searches'
import { editKeepingEndings, withLf, writtenLike } from '@shared/line-endings'
import { mentionLines, mentionNames } from '@shared/mention-link'
import { noteStem } from '@shared/file-names'
import { carryComments } from '../comments'
import { extractOperators, holdsNoneOf, inSearchScope, searchPattern } from './search-pattern'
import { folded } from '@shared/folded'
import { keptParse, searchChanges, type CachedNote, type IndexCache } from './index-cache'
import { readIndexCache, writeIndexCache } from './index-cache-file'
import { compareNames } from '@shared/name-order'
import { oneAtATime } from '@shared/one-at-a-time'

/** How long after a folder appears the vault looks into it again; see `lookAgain`. */
const SECOND_LOOK_MS = 1000

/** How many notes are read at once while the vault is read: enough to keep the disk busy while each is parsed. */
const READS_AT_ONCE = 16

/** How long after the index last changed it is kept on disk: writing it holds this process a tenth of a second. */
const KEEP_AFTER_MS = 30_000

interface IndexedDoc {
  id: string
  title: string
  body: string
  tags: string
}

// Words in one Unicode form, so `niño` typed finds a note that writes it with a combining tilde (third audit,
// files-search 4).
const SEARCH_OPTIONS = {
  fields: ['title', 'body', 'tags'],
  storeFields: ['title'],
  processTerm: folded,
  searchOptions: { boost: { title: 3, tags: 2 }, prefix: true, fuzzy: 0.2, processTerm: folded }
}

/**
 * The in-memory model of a vault: note metadata, extracted tasks, the link
 * graph, and a full-text index. Files on disk stay the source of truth — this
 * is a cache that a watcher keeps honest.
 */
export class Vault extends EventEmitter {
  vaultPath: string | null = null

  private notes = new Map<string, NoteMeta>()
  private tasks = new Map<string, Task[]>()
  private hashes = new Map<string, string>()
  /** Each note's text as last read, so the Problems panel can check links against the index as it is now. */
  private contents = new Map<string, string>()
  /** The day each note was parsed, which `@today` in its tasks was read against; kept with the index. */
  private parsedOn = new Map<string, string>()
  /** Where the index is kept between launches, and the build that reads it (decision 696); unkept unless asked. */
  private keeping: { folder: string; build: string } | null = null
  private keepTimer: NodeJS.Timeout | null = null
  private backlinkMap = new Map<string, Set<string>>()
  /** Resolved frontmatter links: which note names which, under which key. */
  private relationEdges: RelationEdge[] = []
  /**
   * A note changed since the link index and backlinks were built. They are built again when next read: built for each
   * changed note, 500 changed at once built them 500 times, tens of seconds in a 5,000-note vault (decision 616).
   */
  private linksStale = false
  private watcher: FSWatcher | null = null
  private pending = new Map<string, NodeJS.Timeout>()
  /** Lowercased name → relPath, covering full paths, basenames, and aliases. */
  private linkIndex = new Map<string, string>()
  /** Every folder in the vault, including empty ones the note walk misses. */
  private folderCache: string[] = []
  /** Every file by its name, for an embed that gives a name alone. */
  private files = new FilesByName()
  /** Counts reindexes, so one that has been overtaken can tell and hand over to the newest. */
  private reindexRuns = 0
  /** Reindexes still reading. One that began before a move read the vault as it was, and swaps that in last. */
  private reindexesReading = 0
  private latestReindex: Promise<void> = Promise.resolve()
  /** Keeps a copy of every save under `.stone/snapshots` when enabled. */
  snapshotsEnabled = true

  private search_ = new MiniSearch<IndexedDoc>(SEARCH_OPTIONS)

  /** Keep the index in `folder` between launches, read back only by the same `build` (decision 696). */
  keepIndexIn(folder: string, build: string): void {
    this.keeping = { folder, build }
  }

  async open(vaultPath: string): Promise<void> {
    await this.close()
    this.files.forget()
    this.vaultPath = vaultPath
    await ensureDir(vaultPath)
    await this.reindex(true)
    await this.refreshFolders()
    this.startWatching()
  }

  /** Writes the kept index now if a write is waiting, as Stone quits or the vault closes (decision 696). */
  async flushKeptIndex(): Promise<void> {
    if (this.keepTimer) await this.keepNow()
  }

  async close(): Promise<void> {
    await this.flushKeptIndex()
    for (const timer of this.pending.values()) clearTimeout(timer)
    this.pending.clear()
    await this.watcher?.close()
    this.watcher = null
    this.changes.everythingChanged()
    this.notes.clear()
    this.tasks.clear()
    this.hashes.clear()
    this.contents.clear()
    this.parsedOn.clear()
    this.backlinkMap.clear()
    this.search_.removeAll()
  }

  private emitEvent(event: VaultEvent): void {
    this.emit('vault-event', event)
  }

  // ---------------------------------------------------------------- indexing

  /**
   * Reads every file first and swaps the index in one synchronous step. Clearing
   * before the reads let anything that added a note while they were awaited (the
   * watcher, a second reindex) collide with the final fill, which threw on the
   * duplicate and left a folder move half done. A reindex overtaken by a newer one
   * read a vault that has since changed, so it waits for that one instead.
   */
  reindex(fromKept = false): Promise<void> {
    const run = this.readAndSwap(++this.reindexRuns, fromKept)
    this.latestReindex = run
    return run
  }

  private async readAndSwap(run: number, fromKept: boolean): Promise<void> {
    this.reindexesReading++
    try {
      await this.readAndSwapNow(run, fromKept)
    } finally {
      this.reindexesReading--
    }
  }

  private async readAndSwapNow(run: number, fromKept: boolean): Promise<void> {
    if (!this.vaultPath) return
    const keeping = fromKept ? this.keeping : null
    const kept = keeping ? await readIndexCache(keeping.folder, this.vaultPath, keeping.build) : null
    const files = await walkMarkdown(this.vaultPath)
    const today = toISODateLocal(new Date())

    const read = (
      await fewAtATime(files, READS_AT_ONCE, async (file) => {
        try {
          const raw = await readNote(file.absPath)
          const text = withLf(raw)
          const hash = hashContent(raw)
          const entry = kept?.notes[file.relPath]
          const fromEntry = keptParse(entry, hash, text, today, file)
          const parsed = fromEntry ?? parseNote(file.relPath, file.absPath, text, file)
          return [{ parsed, raw, hash, day: fromEntry && entry ? entry.day : today }]
        } catch {
          // Unreadable file (permissions, eviction). Leave it out of the index.
          return []
        }
      })
    ).flat()

    if (run !== this.reindexRuns) {
      await this.latestReindex
      return
    }

    this.changes.everythingChanged()
    this.notes.clear()
    this.tasks.clear()
    this.hashes.clear()
    this.contents.clear()
    this.parsedOn.clear()
    for (const { parsed, raw, day } of read) this.absorb(parsed, raw, day)
    const changed = this.searchOf(read, kept)
    this.rebuildBacklinks()
    this.emitEvent({ type: 'reindexed', count: this.notes.size })
    if (changed) this.keepLater()
  }

  /**
   * The search index of the notes read: the one kept, with the notes changed since taken out and put in again, or one
   * built afresh. Says whether it differs from the one kept.
   */
  private searchOf(read: { parsed: ParsedNote; raw: string; hash: string }[], kept: IndexCache | null): boolean {
    const loaded = kept ? loadedSearch(kept.search) : null
    if (!kept || !loaded) {
      this.search_.removeAll()
      this.search_.addAll(read.map(({ parsed, raw }) => this.toDoc(parsed, raw)))
      return true
    }
    const keptHashes = Object.fromEntries(Object.entries(kept.notes).map(([relPath, note]) => [relPath, note.hash]))
    const hashesNow = new Map(read.map(({ parsed, hash }) => [parsed.meta.relPath, hash]))
    const { drop, add } = searchChanges(keptHashes, hashesNow)
    for (const relPath of drop) loaded.discard(relPath)
    const adding = new Set(add)
    const added = read.filter(({ parsed }) => adding.has(parsed.meta.relPath))
    loaded.addAll(added.map(({ parsed, raw }) => this.toDoc(parsed, raw)))
    this.search_ = loaded
    return drop.length > 0 || add.length > 0
  }

  /** Writes the index to disk once it has been still a while; see `keepNow`. */
  private keepLater(): void {
    if (!this.keeping) return
    if (this.keepTimer) clearTimeout(this.keepTimer)
    this.keepTimer = setTimeout(() => void this.keepNow(), KEEP_AFTER_MS)
    this.keepTimer.unref()
  }

  /**
   * The index as it is now, written for the next launch. Taken in one step, so the notes and the search index kept
   * are of the same moment; a write that fails leaves the next launch to parse what it cannot trust.
   */
  private async keepNow(): Promise<void> {
    if (this.keepTimer) clearTimeout(this.keepTimer)
    this.keepTimer = null
    if (!this.keeping || !this.vaultPath) return
    const notes: Record<string, CachedNote> = {}
    for (const [relPath, meta] of this.notes) {
      const hash = this.hashes.get(relPath)
      const day = this.parsedOn.get(relPath)
      if (hash && day) notes[relPath] = { hash, meta, tasks: this.tasks.get(relPath) ?? [], day }
    }
    const cache = { build: this.keeping.build, vaultPath: this.vaultPath, notes, search: JSON.stringify(this.search_) }
    await writeIndexCache(this.keeping.folder, cache).catch(() => undefined)
  }

  private toDoc(parsed: ParsedNote, raw: string): IndexedDoc {
    return {
      id: parsed.meta.relPath,
      title: parsed.meta.title,
      body: withLf(raw),
      tags: parsed.meta.tags.join(' ')
    }
  }

  /**
   * The hash is of the file as it is, which is what a save is checked against; everything else reads the note
   * with plain line breaks, as the editor holds it. A line ending in `\r` matched no task and opened no code
   * block, so a note written on Windows lost its tasks from the index (decision 271).
   */
  private absorb(parsed: ParsedNote, raw: string, day = toISODateLocal(new Date())): void {
    const text = withLf(raw)
    this.changes.noteChanged(parsed.meta.relPath)
    this.notes.set(parsed.meta.relPath, parsed.meta)
    this.tasks.set(parsed.meta.relPath, parsed.tasks)
    this.hashes.set(parsed.meta.relPath, hashContent(raw))
    this.contents.set(parsed.meta.relPath, text)
    this.parsedOn.set(parsed.meta.relPath, day)
  }

  /** A note's text to read, with plain line breaks whatever the file holds (decision 271). */
  private async readText(absPath: string): Promise<string> {
    return withLf(await readNote(absPath))
  }

  private forget(relPath: string): void {
    this.changes.noteChanged(relPath)
    this.notes.delete(relPath)
    this.tasks.delete(relPath)
    this.hashes.delete(relPath)
    this.contents.delete(relPath)
    this.parsedOn.delete(relPath)
    if (this.search_.has(relPath)) this.search_.discard(relPath)
    this.keepLater()
  }

  /**
   * One lookup table for every way a note can be named: its full relative path,
   * its basename, its title, and any `aliases:` it declares. Rebuilt whenever
   * the note set changes, so resolution is a map hit rather than a scan.
   *
   * Full paths are registered last and win outright — `[[Projects/Review]]`
   * must never be captured by an unrelated note that happens to be called
   * "Review".
   */
  private rebuildLinkIndex(): void {
    this.linkIndex = buildLinkIndex(this.notes.values())
  }

  /**
   * Resolve a link target to a note. Any `#heading` or `^block` suffix is
   * stripped first — those address a position inside the note, not a different
   * note, and treating them as part of the name is what made `[[Note#Section]]`
   * miss and silently create a junk file.
   */
  resolveLink(target: string): string | null {
    this.freshLinks()
    return resolveName(this.linkIndex, target)
  }

  private freshLinks(): void {
    if (this.linksStale) this.rebuildBacklinks()
  }

  /**
   * Every note with something wrong in it, as the Problems panel lists them.
   * Links are checked against the notes as they are now, so fixing the note a
   * link points at clears the link's problem without touching the linking note.
   */
  problems(savedViews: string[]): NoteProblems[] {
    return this.problemsFound.problems(this.notes, this.contents, savedViews)
  }

  private readonly problemsFound = new ProblemsCache()
  private readonly changes = new ChangeLog()

  /**
   * Split a raw link into its note part and its in-note anchor.
   *
   * The rule lives in `@shared/sections` because the editor and the exporter
   * both have to agree with this about where a target ends and a fragment
   * begins — they slice the section this points at.
   */
  static splitTarget(target: string): { name: string; heading: string | null; block: string | null } {
    return splitTarget(target)
  }

  /** The line a `[[Note#Heading]]` or `[[Note^block]]` should scroll to. */
  /**
   * Where an embed's file is: at its path, or, for a name given alone, wherever the vault has a file of that name,
   * the attachments folder looked at first (decision 370). The path as given when nothing answers.
   */
  /** The vault path of an embed's file: where it is looked for first, or, when nothing is there, the second place. */
  async embeddedFile({ path: relPath, byName, orElse }: AssetPlace, attachmentsFolder: string): Promise<string> {
    if ((!byName && orElse === null) || !this.vaultPath || (await exists(toAbsPath(this.vaultPath, relPath)))) {
      return relPath
    }
    // A markdown picture's path read from its note's folder holds nothing, so it is read from the root (484).
    if (orElse !== null) return orElse
    const name = path.posix.basename(relPath)
    return (await this.files.find(this.vaultPath, name, attachmentsFolder).catch(() => null)) ?? relPath
  }

  anchorLine(relPath: string, heading: string | null, block: string | null): number | null {
    const meta = this.notes.get(relPath)
    if (!meta) return null
    if (block) {
      const hit = meta.blocks.find((b) => b.id === block)
      if (hit) return hit.line
    }
    if (heading) {
      const at = headingIndex(meta.headings.map((h) => h.text), heading)
      if (at !== -1) return meta.headings[at].line
    }
    return null
  }

  private rebuildBacklinks(): void {
    this.linksStale = false
    this.rebuildLinkIndex()
    this.backlinkMap.clear()
    this.relationEdges = []

    for (const [relPath, meta] of this.notes) {
      // Containment *is* a link. Every note in a folder, and every folder note
      // one level down, points back at the folder note that defines the folder
      // — without a line of it being written into the file. That is what makes
      // a folder note's Links panel list its contents the way Notion lists a
      // page's children.
      const folderNote = this.homeFolderNote(relPath)
      if (folderNote) {
        if (!this.backlinkMap.has(folderNote)) this.backlinkMap.set(folderNote, new Set())
        this.backlinkMap.get(folderNote)!.add(relPath)
      }

      // Embeds count as backlinks: a note that transcludes another is every
      // bit as much a reference to it as one that merely points at it.
      for (const link of [...meta.links, ...meta.embeds]) {
        const target = this.resolveLink(link)
        if (!target || target === relPath) continue
        if (!this.backlinkMap.has(target)) this.backlinkMap.set(target, new Set())
        this.backlinkMap.get(target)!.add(relPath)
      }

      // A link written in frontmatter is a *typed* link — the key names what
      // the relationship is. That is the whole difference between a backlink
      // and a relation, and it is why these are indexed separately rather than
      // folded into the set above.
      for (const [key, value] of Object.entries(meta.frontmatter)) {
        if (RESERVED_KEYS.has(key)) continue
        for (const name of relationTargets(value)) {
          const target = this.resolveLink(name)
          if (!target || target === relPath) continue
          this.relationEdges.push({ from: relPath, property: key, to: target })
        }
      }
    }
  }

  /** Every resolved frontmatter link in the vault, both directions available. */
  relations(): RelationEdge[] {
    this.freshLinks()
    return this.relationEdges
  }

  private async reloadFile(asked: string): Promise<void> {
    if (!this.vaultPath) return
    let absPath = asked
    let relPath = toRelPath(this.vaultPath, asked)
    try {
      // A disk that ignores case reads a note by any case of its path: by its old name after a rename by case, or
      // through a folder typed in another case. It is listed once, as the disk spells it, and a path never listed is
      // not reported gone (decisions 434, 435).
      const spelled = await spelledOnDisk(this.vaultPath, asked)
      if (spelled !== asked) {
        const to = toRelPath(this.vaultPath, spelled)
        if (this.notes.has(relPath)) {
          this.forget(relPath)
          this.emitEvent({ type: 'note-removed', relPath, to })
        }
        absPath = spelled
        relPath = to
      }
      if (!this.notes.has(relPath)) await this.forgetOtherSpellings(relPath, absPath)
      const note = await this.readInChanged(absPath, relPath)
      if (note) this.emitEvent({ type: 'note-changed', note })
    } catch {
      this.forget(relPath)
      this.linksStale = true
      this.emitEvent({ type: 'note-removed', relPath })
    }
  }

  /** One note read into the index in place of what it held there; the links are built again when next read. */
  private async readIn(absPath: string, relPath: string): Promise<NoteMeta> {
    const st = await fs.stat(absPath)
    return this.takeIn(absPath, relPath, st, await readNote(absPath))
  }

  /**
   * The note read in, or null when the file holds what the index does. The watcher reports each of Stone's own saves,
   * and reading it in again told every window to read the whole vault again, most of a second of this process in
   * 5,000 notes (decision 657).
   */
  private async readInChanged(absPath: string, relPath: string): Promise<NoteMeta | null> {
    const st = await fs.stat(absPath)
    const raw = await readNote(absPath)
    const held =
      this.notes.get(relPath)?.mtime === st.mtimeMs &&
      this.contents.get(relPath) === withLf(raw) &&
      this.hashes.get(relPath) === hashContent(raw)
    return held ? null : this.takeIn(absPath, relPath, st, raw)
  }

  private takeIn(absPath: string, relPath: string, st: Stats, raw: string): NoteMeta {
    const parsed = parseNote(relPath, absPath, withLf(raw), {
      mtimeMs: st.mtimeMs,
      birthtimeMs: st.birthtimeMs,
      size: st.size
    })
    this.absorb(parsed, raw)
    const doc = this.toDoc(parsed, raw)
    if (this.search_.has(relPath)) this.search_.replace(doc)
    else this.search_.add(doc)
    this.linksStale = true
    this.keepLater()
    return parsed.meta
  }

  /**
   * Forget a note listed under another case of the path just found, which the disk reads as this same file. A folder
   * renamed by case outside Stone is reported by its notes' new paths alone, and each stayed listed under its old one
   * too, a ghost that trashing would have taken the note with (decision 449). On a disk that keeps cases apart they
   * are two files.
   */
  private async forgetOtherSpellings(relPath: string, absPath: string): Promise<void> {
    const vaultPath = this.vaultPath
    if (!vaultPath) return
    for (const other of [...this.notes.keys()].filter((listed) => isCaseAlias(listed, relPath))) {
      const spelled = await spelledOnDisk(vaultPath, toAbsPath(vaultPath, other)).catch(() => null)
      if (spelled !== absPath) continue
      this.forget(other)
      this.emitEvent({ type: 'note-removed', relPath: other, to: relPath })
    }
  }

  /**
   * Sync engines rewrite files in bursts, so every path is debounced. The
   * watcher is what keeps Stone correct when Drive or iCloud lands a change
   * from another machine.
   */
  private startWatching(): void {
    const vaultPath = this.vaultPath
    if (!vaultPath) return

    this.watcher = chokidar.watch(vaultPath, {
      ignored: (p: string) => skippedInVault(vaultPath, p),
      ignoreInitial: true,
      awaitWriteFinish: { stabilityThreshold: 250, pollInterval: 60 },
      depth: 12
    })

    const schedule = (absPath: string, remove = false): void => {
      if (!absPath.toLowerCase().endsWith('.md')) {
        this.files.forget()
        // An open canvas or code file reads its file again, as a note does, and the boards listed follow the disk
        // (decisions 453, 457, 459).
        const relPath = toRelPath(vaultPath, absPath)
        this.emitEvent(remove ? { type: 'file-changed', relPath, gone: true } : { type: 'file-changed', relPath })
        return
      }
      const existing = this.pending.get(absPath)
      if (existing) clearTimeout(existing)
      this.pending.set(
        absPath,
        setTimeout(() => {
          this.pending.delete(absPath)
          if (remove) {
            const relPath = toRelPath(this.vaultPath!, absPath)
            this.forget(relPath)
            this.linksStale = true
            this.emitEvent({ type: 'note-removed', relPath })
          } else {
            void this.reloadFile(absPath)
          }
        }, 150)
      )
    }

    const watcher = this.watcher
    watcher
      .on('add', (p) => schedule(p))
      .on('change', (p) => schedule(p))
      .on('unlink', (p) => schedule(p, true))
      .on('addDir', (dir) => {
        setTimeout(() => void this.lookAgain(watcher, dir, schedule), SECOND_LOOK_MS)
        this.files.forget()
        this.foldersMoved(watcher)
      })
      .on('unlinkDir', () => {
        this.files.forget()
        this.foldersMoved(watcher)
      })
  }

  private foldersTimer: ReturnType<typeof setTimeout> | null = null

  /**
   * A folder made, removed or renamed by another program changes the tree as Stone's own do (decision 163). A
   * rename or a sync moves many at once, so the list is read again once they settle.
   */
  private foldersMoved(watcher: FSWatcher): void {
    if (this.foldersTimer) clearTimeout(this.foldersTimer)
    this.foldersTimer = setTimeout(() => {
      this.foldersTimer = null
      if (this.watcher !== watcher) return
      void this.refreshFolders().then(() => {
        if (this.watcher === watcher) this.emitEvent({ type: 'folders-changed' })
      })
    }, 150)
  }

  /**
   * chokidar reads a new folder before it starts watching it, so a note written between the two is never
   * reported (decision 141): a sync, a `git pull` or an unzip that makes a folder and fills it at once could
   * leave a note out until it changed again. By a second after the folder appears chokidar is watching it,
   * and this loads the notes in it that the vault was not told of.
   */
  private async lookAgain(watcher: FSWatcher, folder: string, load: (absPath: string) => void): Promise<void> {
    if (this.watcher !== watcher || !this.vaultPath) return
    for (const file of await walkMarkdown(this.vaultPath, folder)) {
      if (this.watcher !== watcher) return
      if (!this.notes.has(file.relPath) && !this.pending.has(file.absPath)) load(file.absPath)
    }
  }

  // ------------------------------------------------------------------ reads

  listNotes(): NoteMeta[] {
    return [...this.notes.values()].sort(byRecent)
  }

  /** What changed since a window's mark: the notes and tasks it is to read, or all of them (decision 659). */
  changesSince(mark: number | null): VaultChanges {
    const { version, paths } = this.changes.since(mark)
    if (paths === null) {
      const tasks = [...this.tasks.values()].flat().sort(byPlace)
      return { version, whole: true, notes: this.listNotes(), tasks, gone: [] }
    }
    const listed = paths.flatMap((relPath) => this.notes.get(relPath) ?? [])
    const tasks = listed.flatMap((note) => this.tasks.get(note.relPath) ?? [])
    const gone = paths.filter((relPath) => !this.notes.has(relPath))
    return { version, whole: false, notes: listed.sort(byRecent), tasks: tasks.sort(byPlace), gone }
  }

  getMeta(relPath: string): NoteMeta | null {
    return this.notes.get(relPath) ?? null
  }

  async getNote(relPath: string): Promise<Note | null> {
    if (!this.vaultPath) return null
    const meta = this.notes.get(relPath)
    if (!meta) return null
    try {
      const { content, notUtf8 } = await readNoteMarked(meta.path)
      this.hashes.set(relPath, hashContent(content))
      return { ...meta, content: withLf(content), ...(notUtf8 ? { notUtf8: true } : {}) }
    } catch {
      return null
    }
  }

  /** Rewrites a note not saved as UTF-8 as UTF-8, its letters kept, so that it can be edited (decision 481). */
  async convertToUtf8(relPath: string): Promise<void> {
    if (!this.vaultPath) return
    const absPath = toAbsPath(this.vaultPath, relPath)
    assertInsideVault(this.vaultPath, absPath)
    if (await convertNoteToUtf8(absPath)) await this.reloadFile(absPath)
  }

  /** The hash the renderer must echo back on save for conflict detection. */
  getHash(relPath: string): string | null {
    return this.hashes.get(relPath) ?? null
  }

  allTasks(): Task[] {
    return [...this.tasks.values()].flat()
  }

  tasksFor(relPath: string): Task[] {
    return this.tasks.get(relPath) ?? []
  }

  backlinks(relPath: string): NoteMeta[] {
    this.freshLinks()
    const set = this.backlinkMap.get(relPath)
    if (!set) return []
    return [...set].map((p) => this.notes.get(p)).filter((n): n is NoteMeta => Boolean(n))
  }

  /** Each line of each backlinking note that links here, so the Links panel can show why it links. */
  async linkedMentions(relPath: string): Promise<Mention[]> {
    const found: Mention[] = []
    for (const source of this.backlinks(relPath)) {
      try {
        const raw = await this.readText(source.path)
        const lines = linkLines(raw, (name) => this.resolveLink(name) === relPath)
        found.push(...lines.map((hit) => ({ relPath: source.relPath, title: source.title, ...hit })))
      } catch {
        // Unreadable now; its row falls back to the note's excerpt.
      }
    }
    return found
  }

  /** Every tag in the vault with the notes it holds, nested tags taken in, most-used first. */
  tagCounts(): { tag: string; count: number }[] {
    return countTags([...this.notes.values()].map((meta) => meta.tags))
  }

  /**
   * The link graph, resolved. `linkIndex` makes each lookup a map hit, so this
   * stays near-linear in the number of links rather than the O(notes x links) a
   * scan per link would cost on a large vault.
   */
  graph(): GraphData {
    const nodes: GraphNode[] = []
    const position = new Map<string, number>()
    for (const [relPath, meta] of this.notes) {
      position.set(relPath, nodes.length)
      nodes.push({ relPath, title: meta.title, degree: 0, tags: meta.tags })
    }

    const edges: GraphEdge[] = []
    const seen = new Set<string>()
    for (const [relPath, meta] of this.notes) {
      for (const link of [...meta.links, ...meta.embeds]) {
        const target = this.resolveLink(link)
        if (!target || target === relPath) continue

        const key = `${relPath}\u0000${target}`
        if (seen.has(key)) continue
        seen.add(key)

        edges.push({ source: relPath, target })
        nodes[position.get(relPath)!].degree++
        nodes[position.get(target)!].degree++
      }
    }

    return { nodes, edges }
  }

  /**
   * The graph around one note, out to `depth` hops. Links are followed in both
   * directions — a note's neighbourhood is what it points at *and* what points
   * at it, and a one-way walk would leave most notes looking isolated.
   */
  localGraph(relPath: string, depth = 1): GraphData {
    const full = this.graph()
    const adjacency = new Map<string, Set<string>>()
    const link = (a: string, b: string): void => {
      if (!adjacency.has(a)) adjacency.set(a, new Set())
      adjacency.get(a)!.add(b)
    }
    for (const edge of full.edges) {
      link(edge.source, edge.target)
      link(edge.target, edge.source)
    }

    const keep = new Set<string>([relPath])
    let frontier = [relPath]
    for (let step = 0; step < Math.max(1, depth); step++) {
      const next: string[] = []
      for (const node of frontier) {
        for (const neighbour of adjacency.get(node) ?? []) {
          if (keep.has(neighbour)) continue
          keep.add(neighbour)
          next.push(neighbour)
        }
      }
      frontier = next
    }

    return {
      nodes: full.nodes.filter((n) => keep.has(n.relPath)),
      edges: full.edges.filter((e) => keep.has(e.source) && keep.has(e.target))
    }
  }

  /**
   * Notes that name this one in plain text without linking to it. Obsidian
   * calls these unlinked mentions; they are how a vault's implicit structure
   * gets found and turned into real links.
   */
  async unlinkedMentions(relPath: string, limit = 40): Promise<Mention[]> {
    const meta = this.notes.get(relPath)
    if (!meta) return []

    const names = mentionNames(relPath, meta.title, meta.aliases)
    if (names.length === 0) return []

    this.freshLinks()
    const linked = this.backlinkMap.get(relPath) ?? new Set<string>()

    const out: Mention[] = []
    for (const [candidate, candidateMeta] of this.notes) {
      if (candidate === relPath || linked.has(candidate)) continue
      if (out.length >= limit) break
      // The text the vault holds, as the search reads it: one file read a note cost half a second in a 5,000-note
      // vault on each note opened (decision 652).
      const raw = this.contents.get(candidate)
      if (raw === undefined) continue
      // Prose only: a name in the frontmatter, code or another link is not a mention to link (decision 217).
      const line = mentionLines(raw, names)[0]
      if (line === undefined) continue
      out.push({
        relPath: candidate,
        title: candidateMeta.title,
        line,
        text: raw.split('\n')[line].trim().slice(0, 200)
      })
    }
    return out
  }

  /**
   * Full-text search.
   *
   * Two engines, chosen by the query: a regex or an operator-only query is run
   * line by line so it can return exact match offsets, while a plain query goes
   * through MiniSearch for ranking and fuzziness. Either way the caller gets
   * matching lines back — a result list without context is only useful when you
   * already know what you were looking for.
   */
  async search(query: string, options: SearchOptions = {}): Promise<SearchHit[]> {
    const limit = options.limit ?? 40
    // Spaces are searched as typed, so two of them find every double space, as in VS Code (decision 496).
    if (!query) return []

    const scope = extractOperators(query, Boolean(options.regex))
    // A `-word` leaves out the notes holding it, by the text as last read (decision 495).
    const inScope = (meta: NoteMeta): boolean =>
      inSearchScope(meta, scope) && holdsNoneOf(this.contents.get(meta.relPath) ?? '', scope, options)

    if (options.regex || !scope.text) {
      const matcher = scope.text ? searchPattern(scope.text, options) : null
      if (scope.text && !matcher) return []
      const notes = [...this.notes.values()].filter(inScope)
      const hit = (meta: NoteMeta, shown: SearchMatch[], count: number): SearchHit => {
        const { relPath, title, excerpt } = meta
        return { relPath, title, score: count, excerpt, matchedTerms: [], matches: shown, count }
      }
      if (!matcher) return notes.slice(0, limit).map((meta) => hit(meta, [], 0))
      // In a worker, which is stopped when a note takes too long: `(a+)+b` held Stone until it ended (decision 480).
      const paths = notes.map(({ relPath, path }) => ({ relPath, path }))
      const found = await this.regexSearches.run({ source: matcher.source, flags: matcher.flags, limit, notes: paths })
      return (found ?? []).flatMap(({ relPath, shown, count }) => {
        const meta = this.notes.get(relPath)
        return meta ? [hit(meta, shown, count)] : []
      })
    }

    const matcher = searchPattern(scope.text, options)
    const hits: SearchHit[] = []
    for (const result of this.search_.search(scope.text)) {
      const meta = this.notes.get(result.id as string)
      if (!meta || !inScope(meta)) continue
      const found = matcher ? await this.matchesIn(meta, matcher) : { shown: [], count: 0 }
      hits.push({
        relPath: meta.relPath,
        title: meta.title,
        score: result.score,
        excerpt: meta.excerpt,
        matchedTerms: result.terms,
        matches: found.shown,
        count: found.count
      })
      if (hits.length >= limit) return hits
    }
    return matcher ? [...hits, ...(await this.foundInsideWords(matcher, inScope, hits, limit))] : hits
  }

  /**
   * The notes the word index missed that hold the query all the same. It finds a word by its start, so `talo` in
   * "catalog" and `+` in "C++" found nothing, though Replace all, which reads every note, changed them (decision 444).
   * The text as last read picks the notes to read again.
   */
  private async foundInsideWords(
    matcher: RegExp,
    inScope: (meta: NoteMeta) => boolean,
    listed: SearchHit[],
    limit: number
  ): Promise<SearchHit[]> {
    const skip = new Set(listed.map((hit) => hit.relPath))
    const hits: SearchHit[] = []
    for (const meta of this.notes.values()) {
      if (listed.length + hits.length >= limit) break
      if (skip.has(meta.relPath) || !inScope(meta) || !matcher.test(this.contents.get(meta.relPath) ?? '')) continue
      const found = await this.matchesIn(meta, matcher)
      if (found.count === 0) continue
      hits.push({
        relPath: meta.relPath,
        title: meta.title,
        score: found.count,
        excerpt: meta.excerpt,
        matchedTerms: [],
        matches: found.shown,
        count: found.count
      })
    }
    return hits
  }

  /** Every match to list, and how many matches the whole note holds. */
  private async matchesIn(meta: NoteMeta, matcher: RegExp): Promise<{ shown: SearchMatch[]; count: number }> {
    let raw: string
    try {
      raw = await this.readText(meta.path)
    } catch {
      return { shown: [], count: 0 }
    }
    const count = countMatches(raw, new RegExp(matcher.source, `${matcher.flags}g`))
    return { shown: lineMatches(raw, matcher), count }
  }

  /**
   * What replacing a query across the vault would do, counted over every match
   * in every note in scope: the number the confirmation shows is the number
   * that replaceAll then rewrites.
   */
  async replacePlan(query: string, replacement: string, options: SearchOptions = {}): Promise<ReplaceCount> {
    let notes = 0
    let replacements = 0
    for (const { count } of await this.replacements(query, replacement, options)) {
      notes++
      replacements += count
    }
    return { notes, replacements }
  }

  /** Replace every match of a query across the vault, keeping each note's old text for an undo. */
  async replaceAll(
    query: string,
    replacement: string,
    options: SearchOptions = {}
  ): Promise<ReplaceCount & { changes: ReplaceChange[] }> {
    const changes: ReplaceChange[] = []
    let replacements = 0
    for (const { meta, before, after, count } of await this.replacements(query, replacement, options)) {
      await writeNoteAtomic(meta.path, after)
      await this.reloadFile(meta.path)
      changes.push({ relPath: meta.relPath, before, after })
      replacements += count
    }
    return { notes: changes.length, replacements, changes }
  }

  /** Put back what a replace changed, skipping any note edited or removed since. */
  async undoReplace(changes: ReplaceChange[]): Promise<{ restored: number; skipped: string[] }> {
    const vaultPath = this.vaultPath
    if (!vaultPath) return { restored: 0, skipped: changes.map((change) => change.relPath) }
    let restored = 0
    const skipped: string[] = []
    for (const change of changes) {
      const absPath = toAbsPath(vaultPath, change.relPath)
      // The changes come back from the window, so a path is checked before it is written.
      assertInsideVault(vaultPath, absPath)
      let current: string | null
      try {
        current = await readNote(absPath)
      } catch {
        current = null
      }
      if (current === null || !undoable(current, change)) {
        skipped.push(change.relPath)
        continue
      }
      await writeNoteAtomic(absPath, change.before)
      await this.reloadFile(absPath)
      restored++
    }
    return { restored, skipped }
  }

  /** What each matched text becomes, for the search view to show before anything is written. */
  previewReplace(query: string, replacement: string, options: SearchOptions, matched: string[]): string[] {
    const matcher = searchPattern(extractOperators(query, Boolean(options.regex)).text, options, true)
    return matched.map((text) => (matcher ? replacementFor(text, matcher, replacement, Boolean(options.regex)) : text))
  }

  /** Replace one match, named by its line and place; null when the note has changed since the search. */
  async replaceOne(relPath: string, span: MatchSpan, query: string, replacement: string, options: SearchOptions): Promise<ReplaceChange | null> {
    const meta = this.notes.get(relPath)
    if (!meta) return null
    const before = await readNote(meta.path)
    const [insert] = this.previewReplace(query, replacement, options, [span.matched])
    const after = replaceMatchAt(before, span, insert)
    if (after === null || after === before) return null
    await writeNoteAtomic(meta.path, after)
    await this.reloadFile(meta.path)
    return { relPath, before, after }
  }

  /** Replace every match in one note. */
  async replaceInNote(relPath: string, query: string, replacement: string, options: SearchOptions): Promise<ReplaceCount & { changes: ReplaceChange[] }> {
    const change = (await this.replacements(query, replacement, options)).find(({ meta }) => meta.relPath === relPath)
    if (!change) return { notes: 0, replacements: 0, changes: [] }
    await writeNoteAtomic(change.meta.path, change.after)
    await this.reloadFile(change.meta.path)
    return { notes: 1, replacements: change.count, changes: [{ relPath, before: change.before, after: change.after }] }
  }

  /** Each note in the query's scope that the replace would change, with its new text. */
  private async replacements(
    query: string,
    replacement: string,
    options: SearchOptions
  ): Promise<{ meta: NoteMeta; before: string; after: string; count: number }[]> {
    const scope = extractOperators(query, Boolean(options.regex))
    const matcher = searchPattern(scope.text, options, true)
    if (!matcher) return []
    const out: { meta: NoteMeta; before: string; after: string; count: number }[] = []
    for (const meta of [...this.notes.values()]) {
      if (!inSearchScope(meta, scope)) continue
      let before: string
      try {
        before = await readNote(meta.path)
      } catch {
        continue
      }
      if (!holdsNoneOf(before, scope, options)) continue
      // Replaced with plain line breaks, since a line's `^` also falls between a `\r` and its `\n` (decision 272).
      const replaced = replaceIn(withLf(before), matcher, replacement, Boolean(options.regex))
      const after = writtenLike(replaced.after, before)
      const count = replaced.count
      if (count === 0 || after === before) continue
      out.push({ meta, before, after, count })
    }
    return out
  }

  /** The vault's inferred property schema, for the properties panel and views. */
  properties(): PropertyDef[] {
    return inferProperties([...this.notes.values()].map((n) => n.frontmatter))
  }

  stats(): VaultStats {
    const tasks = this.allTasks()
    return {
      notes: this.notes.size,
      tasks: tasks.length,
      openTasks: tasks.filter((t) => t.status === 'todo' || t.status === 'doing').length,
      words: [...this.notes.values()].reduce((sum, note) => sum + note.words, 0),
      tags: this.tagCounts().length
    }
  }

  /**
   * Per-day activity used by the Strata Rail: notes anchored to the day, notes
   * touched that day, and tasks completed with that due date.
   */
  activityByDay(): Record<string, number> {
    const out: Record<string, number> = {}
    const bump = (day: string, amount: number): void => {
      out[day] = (out[day] ?? 0) + amount
    }

    for (const meta of this.notes.values()) {
      if (meta.date) bump(meta.date, 2)
      const touched = new Date(meta.mtime)
      const day = `${touched.getFullYear()}-${String(touched.getMonth() + 1).padStart(2, '0')}-${String(touched.getDate()).padStart(2, '0')}`
      bump(day, 1)
    }
    for (const task of this.allTasks()) {
      if (task.due) bump(task.due.slice(0, 10), task.status === 'done' ? 2 : 1)
    }
    return out
  }

  // ----------------------------------------------------------------- writes

  /** Non-empty, trimmed lines — the shape of a note, ignoring reflow. */
  private static bodyLines(text: string): string[] {
    const out = new Set<string>()
    for (const raw of text.split('\n')) {
      const line = raw.trim()
      if (line.length > 0) out.add(line)
    }
    return [...out]
  }

  /** Fraction of `a`'s distinct lines that also appear in `b`. */
  private static lineOverlap(a: string[], b: string[]): number {
    if (a.length === 0) return 0
    const pool = new Set(b)
    let hit = 0
    for (const line of a) if (pool.has(line)) hit++
    return hit / a.length
  }

  /**
   * Catch a save that would silently destroy a note.
   *
   * Editing shrinks a note gradually; it does not replace the whole body, in one
   * write, with text that is already sitting in a different note. That pattern is
   * the signature of a stale editor still bound to the path it had before the
   * user switched notes, and it is invisible when it happens — the note simply
   * becomes a copy of its neighbour.
   *
   * Both halves have to hold: most of the note is discarded, *and* what replaces
   * it is nearly all of another note. Deleting a big section trips the first and
   * not the second, so ordinary editing is untouched. The comparison is fuzzy
   * because the incoming text is mid-edit — the keystroke that exposed the stale
   * binding is already in it — so byte equality would miss the very case this
   * exists to catch.
   *
   * Reading candidates from disk is affordable because the size filter keeps the
   * set tiny and nothing reaches this point unless a note is about to be gutted.
   *
   * Returns the note the incoming content belongs to, or null to allow the save.
   */
  private async detectClobber(
    relPath: string,
    previous: string | null,
    next: string
  ): Promise<string | null> {
    // Nothing to destroy: a new file, or a save that changes nothing.
    if (previous === null || previous === next) return null

    // Short notes are cheap to retype and noisy to guard; a stub legitimately
    // gets replaced wholesale by a template or a paste.
    if (previous.length < 400) return null

    // Gradual editing, not a wholesale replacement.
    if (next.length > previous.length / 2) return null

    const nextLines = Vault.bodyLines(next)
    // Too little structure left to say whose text this is.
    if (nextLines.length < 3) return null

    // Byte size vs UTF-16 length differ under emoji; err wide, the cost is a
    // couple of extra reads on a path that almost never runs.
    const tolerance = Math.max(64, Math.round(next.length * 0.15))

    for (const [otherPath, meta] of this.notes) {
      if (otherPath === relPath) continue
      if (Math.abs(meta.size - next.length) > tolerance) continue
      const other = await readNote(meta.path).catch(() => null)
      if (other === null) continue
      if (Vault.lineOverlap(nextLines, Vault.bodyLines(other)) >= 0.8) return otherPath
    }
    return null
  }

  async saveNote(relPath: string, content: string, expectedHash?: string): Promise<
    { ok: true; hash: string } | { ok: false; error: string }
  > {
    if (!this.vaultPath) return { ok: false, error: 'No vault is open.' }
    const absPath = toAbsPath(this.vaultPath, relPath)
    assertInsideVault(this.vaultPath, absPath)

    try {
      const previous = await readNote(absPath).catch(() => null)
      // The editor holds plain line breaks; the file keeps the ending it was written with (decision 147).
      const written = writtenLike(content, previous)

      const clobbered = await this.detectClobber(relPath, previous, written)
      if (clobbered) {
        return {
          ok: false,
          error:
            `Refusing to save: this would replace "${relPath}" with the contents of ` +
            `"${clobbered}", discarding what the note held. If you meant to copy that ` +
            `note, duplicate it instead.`
        }
      }

      // Archive the version being replaced, not the one being written — the
      // point of recovery is to get back what you had before the save. The
      // rolling snapshot and the permanent backup take the same stamp, so the
      // two stores name the same version identically and the history panel can
      // merge them instead of listing every save twice.
      if (previous !== null && previous !== written) {
        const stamp = Date.now()
        if (this.snapshotsEnabled) {
          await writeSnapshot(this.vaultPath, relPath, previous, stamp).catch(() => {})
        }
        // Not gated on a setting: backups are the floor under an accidental
        // overwrite, and a floor you can switch off is not one.
        await writeBackup(this.vaultPath, relPath, previous, stamp).catch(() => {})
      }

      const result = await writeNoteAtomic(absPath, written, expectedHash)
      const hash = hashContent(written)
      this.hashes.set(relPath, hash)
      if (result.conflictBackup) {
        // Indexed before it is announced: the notice's Compare reads it straight away.
        await this.reloadFile(result.conflictBackup)
        this.emitEvent({
          type: 'conflict',
          relPath,
          backupPath: toRelPath(this.vaultPath, result.conflictBackup)
        })
      }
      await this.reloadFile(absPath)
      return { ok: true, hash }
    } catch (err) {
      return { ok: false, error: (err as Error).message }
    }
  }

  createNote(folder: string, title: string, content?: string): Promise<{ relPath: string } | { error: string }> {
    // One at a time: a free name is found and then written, so two of one title made at once, as clips arriving
    // together are, chose the same name and the second was written over the first (decision 473).
    return this.creating(() => this.writeNewNote(folder, title, content))
  }

  private readonly creating = oneAtATime()
  private readonly regexSearches = new RegexSearches()

  private async writeNewNote(
    folder: string,
    title: string,
    content?: string
  ): Promise<{ relPath: string } | { error: string }> {
    if (!this.vaultPath) return { error: 'No vault is open.' }
    const dir = path.join(this.vaultPath, ...folder.split('/').filter(Boolean))
    assertInsideVault(this.vaultPath, dir)
    await ensureDir(dir)

    const asked = await uniquePath(dir, sanitizeFilename(title))
    const body = content ?? `# ${title}\n\n`
    await writeNoteAtomic(asked, body)
    // By the folder's own spelling, which a disk that ignores case lets be typed in any case (decision 435).
    const absPath = await spelledOnDisk(this.vaultPath, asked)
    await this.reloadFile(absPath)
    return { relPath: toRelPath(this.vaultPath, absPath) }
  }

  async deleteNote(relPath: string): Promise<{ ok: boolean; trashed?: string }> {
    if (!this.vaultPath) return { ok: false }
    const absPath = toAbsPath(this.vaultPath, relPath)
    assertInsideVault(this.vaultPath, absPath)
    const trashed = await trashNote(this.vaultPath, absPath)
    this.forget(relPath)
    this.linksStale = true
    this.emitEvent({ type: 'note-removed', relPath })
    return { ok: true, trashed }
  }

  /** A file that is not a note, such as a board, into the trash under its own extension (decisions 576 and 578). */
  async deleteFile(relPath: string): Promise<{ trashed: string }> {
    if (!this.vaultPath) throw new Error('No vault is open.')
    return { trashed: await trashFile(this.vaultPath, relPath) }
  }

  /** Rename a note and repoint every `[[wikilink]]` that referenced it. */
  async renameNote(
    relPath: string,
    nextTitle: string
  ): Promise<{ relPath: string } | { error: string }> {
    if (!this.vaultPath) return { error: 'No vault is open.' }
    const meta = this.notes.get(relPath)
    if (!meta) return { error: 'Note not found.' }

    // Renaming a folder note renames the folder it defines: the two share a
    // name by definition, and letting them drift apart is what leaves a folder
    // silently undefined. `renameFolder` carries the note along.
    const defines = folderDefinedBy(relPath)
    if (defines) {
      const result = await this.renameFolder(defines, nextTitle)
      if ('error' in result) return result
      const moved = folderNotePath(result.relPath)
      return moved ? { relPath: moved } : { error: 'That folder note could not be renamed.' }
    }

    const plan = this.planLinkRewrite([relPath])
    const dir = path.dirname(meta.path)
    // The note's own file is not a collision — that is what a case-only rename
    // looks like on macOS.
    const nextPath = await uniquePath(dir, sanitizeFilename(nextTitle), meta.path)
    assertInsideVault(this.vaultPath, nextPath)
    // The notes as canvas cards find them, before the rename (decision 462).
    const notesBefore = [...this.notes.keys()].map((note) => ({ relPath: note }))
    await fs.rename(meta.path, nextPath)

    const nextRel = toRelPath(this.vaultPath, nextPath)
    await carryHistory(this.vaultPath, new Map([[relPath, nextRel]])).catch(() => {})
    await carryComments(this.vaultPath, new Map([[relPath, nextRel]])).catch(() => {})
    for (const rewritten of await this.rewriteLinksTo(plan, new Map([[relPath, nextRel]]))) {
      if (rewritten !== nextPath) await this.reloadFile(rewritten)
    }
    await this.retargetCanvases((file) => movedCard(file, notesBefore, new Map([[relPath, nextRel]])))

    this.forget(relPath)
    await this.reloadFile(nextPath)
    this.emitEvent({ type: 'note-removed', relPath })
    return { relPath: toRelPath(this.vaultPath, nextPath) }
  }

  /** Rewrite a single line in place — how task toggles are persisted. */
  async replaceLine(
    relPath: string,
    line: number,
    nextText: string
  ): Promise<{ ok: boolean; error?: string }> {
    if (!this.vaultPath) return { ok: false, error: 'No vault is open.' }
    const absPath = toAbsPath(this.vaultPath, relPath)
    assertInsideVault(this.vaultPath, absPath)
    try {
      const raw = await readNote(absPath)
      const lines = withLf(raw).split('\n')
      if (line < 0 || line >= lines.length) return { ok: false, error: 'Line is out of range.' }
      lines[line] = nextText
      await writeNoteAtomic(absPath, writtenLike(lines.join('\n'), raw))
      await this.reloadFile(absPath)
      return { ok: true }
    } catch (err) {
      return { ok: false, error: (err as Error).message }
    }
  }

  /**
   * Append a task to a single, fixed inbox note — the quick-add and web
   * clipper "add task" path. Not date-based: there is no daily note to
   * anchor it to, so every quick-added task lands in the same running list.
   */
  async appendTask(
    folder: string,
    taskLine: string
  ): Promise<{ relPath: string } | { error: string }> {
    if (!this.vaultPath) return { error: 'No vault is open.' }
    const typed = insideFolder(this.vaultPath, folder)
    await ensureDir(typed)
    // The folder by its own spelling, and the list by what is on disk: an inbox typed in another case took the
    // list for a new one, as the vault lists it by the folder's spelling, and wrote a fresh one over its tasks
    // (decision 436).
    const absPath = path.join(await spelledOnDisk(this.vaultPath, typed), 'Tasks.md')
    const relPath = toRelPath(this.vaultPath, absPath)

    if (!(await exists(absPath))) {
      await writeNoteAtomic(absPath, '# Tasks\n\n')
      await this.reloadFile(absPath)
    }
    await appendLine(absPath, taskLine)
    await this.reloadFile(absPath)
    return { relPath }
  }

  // ------------------------------------------------------------- templates

  /** Notes living in the template folder, which are offered when creating. */
  async templates(folder: string): Promise<NoteMeta[]> {
    if (!this.vaultPath) return []
    // By the folder's own spelling: a vault's `templates` under the setting `Templates` offered none (decision 442).
    const typed = path.join(this.vaultPath, ...folder.split('/').filter(Boolean))
    const spelled = await spelledOnDisk(this.vaultPath, typed).catch(() => typed)
    const prefix = `${toRelPath(this.vaultPath, spelled)}/`
    return [...this.notes.values()]
      .filter((n) => n.relPath.startsWith(prefix))
      .sort((a, b) => compareNames(a.title, b.title))
  }

  /**
   * Expand a template's placeholders. Kept to the handful Templater users reach
   * for first; anything more would be a scripting language living in a note.
   */
  static fillTemplate(body: string, context: { title: string; date: string }): string {
    const d = new Date(`${context.date}T00:00:00`)
    const pad = (n: number): string => String(n).padStart(2, '0')
    const values: Record<string, string> = {
      title: context.title,
      date: context.date,
      time: `${pad(new Date().getHours())}:${pad(new Date().getMinutes())}`,
      year: String(d.getFullYear()),
      month: pad(d.getMonth() + 1),
      day: pad(d.getDate()),
      weekday: d.toLocaleDateString(undefined, { weekday: 'long' }),
      yesterday: shiftDay(context.date, -1),
      tomorrow: shiftDay(context.date, 1)
    }
    return body.replace(/\{\{\s*([a-z]+)\s*\}\}/gi, (whole, key: string) => {
      const value = values[key.toLowerCase()]
      return value ?? whole
    })
  }

  async createFromTemplate(
    folder: string,
    title: string,
    templateRelPath: string
  ): Promise<{ relPath: string } | { error: string }> {
    if (!this.vaultPath) return { error: 'No vault is open.' }
    const template = this.notes.get(templateRelPath)
    if (!template) return { error: 'That template is no longer in the vault.' }
    let body: string
    try {
      body = await readNote(template.path)
    } catch {
      return { error: 'That template could not be read.' }
    }
    const filled = Vault.fillTemplate(body, {
      title,
      date: toISODateLocal(new Date())
    })
    return this.createNote(folder, title, filled)
  }

  // ---------------------------------------------------------- folder notes

  /**
   * The folder note a given note belongs under, if that note exists.
   *
   * A folder note belongs to its *grandparent* folder, not to the folder it
   * defines — otherwise `Projects/Q3/Q3.md` would be its own parent and the
   * breadcrumb would loop.
   */
  private homeFolderNote(relPath: string): string | null {
    const target = folderNotePath(homeFolder(relPath))
    if (!target || target === relPath) return null
    return this.notes.has(target) ? target : null
  }

  /** The note defining a folder, or null when the folder has none yet. */
  folderNote(folderRel: string): string | null {
    const target = folderNotePath(folderRel)
    if (!target) return null
    return this.notes.has(target) ? target : null
  }

  /**
   * Open a folder's note, writing a starter one the first time.
   *
   * Created on demand rather than eagerly for every folder in the vault: a
   * folder you have never opened does not need a file, and manufacturing one
   * per directory on first scan would be a sizeable unrequested commit to
   * somebody's synced vault.
   */
  async ensureFolderNote(folderRel: string): Promise<{ relPath: string } | { error: string }> {
    if (!this.vaultPath) return { error: 'No vault is open.' }
    const target = folderNotePath(folderRel)
    if (!target) return { error: 'The vault root cannot have a folder note.' }
    if (this.notes.has(target)) return { relPath: target }

    const absPath = toAbsPath(this.vaultPath, target)
    assertInsideVault(this.vaultPath, absPath)
    if (await exists(absPath)) {
      await this.reloadFile(absPath)
      return { relPath: target }
    }

    await ensureDir(path.dirname(absPath))
    const name = folderRel.split('/').pop() ?? folderRel
    await writeNoteAtomic(absPath, `# ${name}\n\n`)
    await this.reloadFile(absPath)
    return { relPath: target }
  }

  // --------------------------------------------------------------- folders

  folders(): string[] {
    if (!this.vaultPath) return []
    return this.folderCache
  }

  async refreshFolders(): Promise<string[]> {
    if (!this.vaultPath) return []
    this.folderCache = await listFolders(this.vaultPath)
    return this.folderCache
  }

  async createFolder(relPath: string): Promise<{ relPath: string } | { error: string }> {
    if (!this.vaultPath) return { error: 'No vault is open.' }

    // The leaf here is whatever the user typed, so every segment is sanitised
    // the way a note title is. Without it a name holding a colon or a slash
    // makes a folder the vault can list but not reliably address again.
    const clean = relPath
      .split('/')
      .filter((segment) => segment.length > 0)
      .map((segment) => sanitizeFilename(segment))
      .join('/')
    if (!clean) return { error: 'That name cannot be used for a folder.' }

    const dir = toAbsPath(this.vaultPath, clean)
    assertInsideVault(this.vaultPath, dir)
    if (await exists(dir)) return { error: 'A folder with that name already exists.' }

    // Only the folder: a note written into it unasked turns up in git, sync and
    // every other tool as a file nobody made. Its folder note is written when
    // someone asks for it from the folder's menu.
    await ensureDir(dir)
    await this.refreshFolders()
    return { relPath: clean }
  }

  /**
   * Move a note or folder. A link by name still finds a moved note and is left
   * alone; links by path, and the moved notes' own relative links, are
   * rewritten (see `@shared/link-rewrite`).
   */
  async movePath(fromRel: string, toRel: string): Promise<{ relPath: string } | { error: string }> {
    if (!this.vaultPath) return { error: 'No vault is open.' }
    try {
      // Captured before the move: once the folder is gone from the index there
      // is no honest way to tell which `[[Q3 Launch]]` meant the folder note
      // and which meant some unrelated note of the same name.
      const carry = this.planFolderNoteCarry(fromRel, toRel)
      const inside = [...this.notes.keys()].filter((relPath) => relPath === fromRel || relPath.startsWith(`${fromRel}/`))
      // The notes as cards find them, before the move (decision 462).
      const notesBefore = [...this.notes.keys()].map((relPath) => ({ relPath }))
      const files = await this.otherFilesMoving(fromRel)
      const plan = this.planLinkRewrite([...inside, ...files])
      const moved = await movePath(this.vaultPath, fromRel, toRel)
      const carried = carry ? await this.carryFolderNote(carry, moved) : false
      const movedTo = (relPath: string): [string, string] => [relPath, `${moved}${relPath.slice(fromRel.length)}`]
      const moves = new Map(inside.map(movedTo))
      const folderNote = folderNotePath(fromRel)
      if (carry && carried && folderNote) moves.set(folderNote, `${moved}/${carry.newName}.md`)
      await carryHistory(this.vaultPath, moves).catch(() => {})
      await carryComments(this.vaultPath, moves).catch(() => {})
      // Files too, for a card that shows a board or a picture moved on its own, not inside a folder (decision 579).
      const everything = new Map([...moves, ...files.map(movedTo)])
      const rewritten = await this.rewriteLinksTo(plan, everything)
      await this.retargetCanvases((file) => movedCard(file, notesBefore, everything, { from: fromRel, to: moved }))
      await this.takeInMove(moves, rewritten)
      await this.refreshFolders()
      return { relPath: moved }
    } catch (err) {
      return { error: (err as Error).message }
    }
  }

  /**
   * The index after a move: the moved notes under their new paths, and the notes whose links it rewrote, read again.
   * Nothing else changed, and the move read every note in the vault again, seconds in a large one (decision 616).
   */
  private async takeInMove(moves: Map<string, string>, rewritten: string[]): Promise<void> {
    const vaultPath = this.vaultPath
    if (!vaultPath) return
    // A reindex reading the vault from before the move would swap the old paths back in; a newer one overtakes it.
    if (this.reindexesReading > 0) return this.reindex()
    for (const from of moves.keys()) this.forget(from)
    this.linksStale = true
    const changed = new Set([...[...moves.values()].map((to) => toAbsPath(vaultPath, to)), ...rewritten])
    for (const absPath of changed) {
      const relPath = toRelPath(vaultPath, absPath)
      await this.readIn(absPath, relPath).catch(() => this.forget(relPath))
    }
  }

  /** The files other than notes that a move carries, by vault path: a folder's, or the one file (decision 441). */
  private async otherFilesMoving(fromRel: string): Promise<string[]> {
    if (!this.vaultPath) return []
    const stat = await fs.stat(toAbsPath(this.vaultPath, fromRel)).catch(() => null)
    if (!stat) return []
    const files = stat.isDirectory() ? await walkFiles(this.vaultPath, fromRel) : [fromRel]
    return files.filter((relPath) => !/\.md$/i.test(relPath))
  }

  /**
   * A folder note is named after its folder, so renaming the folder has to
   * rename the note too — otherwise `Archive/Q3 Launch.md` is left sitting in
   * a folder called `Archive` and stops defining anything.
   */
  private planFolderNoteCarry(
    fromRel: string,
    toRel: string
  ): { oldName: string; newName: string } | null {
    const oldName = fromRel.split('/').pop() ?? ''
    const newName = toRel.split('/').pop() ?? ''
    if (!oldName || oldName === newName) return null

    const noteRel = folderNotePath(fromRel)
    if (!noteRel || !this.notes.has(noteRel)) return null

    return { oldName, newName }
  }

  /** Rename the moved folder's note after its folder; false when another file has that name. */
  private async carryFolderNote(carry: { oldName: string; newName: string }, toRel: string): Promise<boolean> {
    if (!this.vaultPath) return false
    const dir = toAbsPath(this.vaultPath, toRel)
    const from = path.join(dir, `${carry.oldName}.md`)
    const to = path.join(dir, `${carry.newName}.md`)
    // On a case-insensitive volume `to` "exists" during a case-only rename, as the very file being renamed. Names
    // compared case-folded took a different note on a case-sensitive one for the same file, and renamed the
    // folder note onto it (decision 279); the file itself settles it.
    if ((await exists(to)) && !(await isSameEntry(from, to))) return false
    if (!(await exists(from))) return false
    await fs.rename(from, to)
    return true
  }

  /**
   * What a move needs to know before it happens: how each link name resolved,
   * and which notes may link to the moved ones. Every link to a note ends in
   * its file name, whatever form it takes, so that narrows the files to read;
   * the moved notes are read too, for their own relative links.
   */
  private planLinkRewrite(moving: string[]): { resolve: (name: string) => string | null; candidates: string[] } {
    this.freshLinks()
    const index = new Map(this.linkIndex)
    const resolve = (name: string): string | null => resolveName(index, name)
    const names = new Set(moving.map((relPath) => nameKey(noteStem(path.basename(relPath)))))
    const linksTo = (link: string): boolean => names.has(nameKey(link.slice(link.lastIndexOf('/') + 1)))
    // A note that names one only in its properties links to it too; its relations broke on a rename (decision 440).
    const named = (meta: NoteMeta): string[] => [
      ...meta.links,
      ...meta.embeds,
      ...Object.values(meta.frontmatter).flatMap(relationTargets)
    ]
    // A note does not list the pictures it shows in markdown, `![a cat](Pics/cat.png)`, so a move that carries a file
    // other than a note reads every note (decision 441).
    const carriesFiles = moving.some((relPath) => !this.notes.has(relPath))
    const candidates = [...this.notes.values()]
      .filter((meta) => carriesFiles || moving.includes(meta.relPath) || named(meta).some(linksTo))
      .map((meta) => meta.relPath)
    return { resolve, candidates }
  }

  /** Rewrite the links in each candidate after the moves; returns the files written. */
  private async rewriteLinksTo(
    plan: { resolve: (name: string) => string | null; candidates: string[] },
    moves: Map<string, string>
  ): Promise<string[]> {
    if (!this.vaultPath) return []
    const written: string[] = []
    const vaultPath = this.vaultPath
    // A file was there before the moves if it moved from there or is there still (third audit, files-search 3).
    const fileExists = (relPath: string): boolean => moves.has(relPath) || existsSync(toAbsPath(vaultPath, relPath))
    for (const before of plan.candidates) {
      const after = moves.get(before) ?? before
      const absPath = toAbsPath(this.vaultPath, after)
      try {
        const raw = await readNote(absPath)
        const ctx = { source: { before, after }, moves, resolve: plan.resolve, fileExists }
        const updated = editKeepingEndings(raw, (text) => rewriteLinks(text, ctx))
        if (updated === raw) continue
        await writeNoteAtomic(absPath, updated)
        written.push(absPath)
      } catch {
        // A note we cannot rewrite is not a reason to undo the move.
      }
    }
    return written
  }

  /** Point every canvas card that shows a moved file at its new place (decision 212). */
  private async retargetCanvases(movedTo: (file: string) => string | null): Promise<void> {
    if (!this.vaultPath) return
    for (const canvas of await listCanvases(this.vaultPath)) {
      try {
        const updated = retargetCards(await readCanvas(this.vaultPath, canvas.relPath), movedTo)
        if (updated) await writeCanvas(this.vaultPath, canvas.relPath, updated)
      } catch {
        // As with notes, a canvas we cannot rewrite is not a reason to undo the move.
      }
    }
  }

  async renameFolder(relPath: string, name: string): Promise<{ relPath: string } | { error: string }> {
    const parent = relPath.includes('/') ? relPath.slice(0, relPath.lastIndexOf('/')) : ''
    const clean = sanitizeFilename(name)
    return this.movePath(relPath, parent ? `${parent}/${clean}` : clean)
  }

  async deleteFolder(relPath: string): Promise<{ ok: boolean; error?: string; trashed?: string }> {
    if (!this.vaultPath) return { ok: false, error: 'No vault is open.' }
    try {
      const trashed = await trashFolder(this.vaultPath, relPath)
      await this.reindex()
      await this.refreshFolders()
      return { ok: true, trashed }
    } catch (err) {
      return { ok: false, error: (err as Error).message }
    }
  }

  /** Move a note into a different folder, keeping its filename. */
  async moveNote(relPath: string, folder: string): Promise<{ relPath: string } | { error: string }> {
    const base = path.basename(relPath)
    const target = folder ? `${folder.replace(/\/+$/, '')}/${base}` : base
    if (target === relPath) return { relPath }
    return this.movePath(relPath, target)
  }

  // ----------------------------------------------------------------- trash

  async trash(): Promise<TrashEntry[]> {
    if (!this.vaultPath) return []
    return listTrash(this.vaultPath)
  }

  async restore(trashRelPath: string, fallbackFolder: string): Promise<{ relPath: string } | { error: string }> {
    if (!this.vaultPath) return { error: 'No vault is open.' }
    try {
      const relPath = await restoreFromTrash(this.vaultPath, trashRelPath, fallbackFolder)
      // A restored folder brings many notes back at once, so the index is rebuilt rather than patched.
      if (relPath.toLowerCase().endsWith('.md')) await this.reloadFile(toAbsPath(this.vaultPath, relPath))
      else {
        await this.reindex()
        await this.refreshFolders()
      }
      return { relPath }
    } catch (err) {
      return { error: (err as Error).message }
    }
  }

  async folderContents(relPath: string): Promise<FolderContents> {
    if (!this.vaultPath) throw new Error('No vault is open.')
    return folderContents(this.vaultPath, relPath)
  }

  async previewTrash(trashRelPath: string): Promise<TrashPreview> {
    if (!this.vaultPath) throw new Error('No vault is open.')
    return previewTrashed(this.vaultPath, trashRelPath)
  }

  async emptyTrash(): Promise<number> {
    if (!this.vaultPath) return 0
    return emptyTrash(this.vaultPath)
  }

  // ------------------------------------------------------------- snapshots

  async snapshots(relPath: string): Promise<Snapshot[]> {
    if (!this.vaultPath) return []
    return listSnapshots(this.vaultPath, relPath)
  }

  async snapshot(relPath: string, id: string): Promise<string | null> {
    if (!this.vaultPath) return null
    return readSnapshot(this.vaultPath, relPath, id)
  }

  // --------------------------------------------------------------- backups

  async backups(relPath: string): Promise<Backup[]> {
    if (!this.vaultPath) return []
    return listBackups(this.vaultPath, relPath)
  }

  async backup(relPath: string, id: string): Promise<string | null> {
    if (!this.vaultPath) return null
    return readBackup(this.vaultPath, relPath, id)
  }

  // ----------------------------------------------------------- attachments

  /** Store a pasted or dropped file and hand back the markdown to insert. */
  async saveAttachment(
    folder: string,
    data: Uint8Array,
    name: string
  ): Promise<{ relPath: string; markdown: string } | { error: string }> {
    if (!this.vaultPath) return { error: 'No vault is open.' }
    try {
      const relPath = await saveAttachment(this.vaultPath, folder, data, name)
      // Anything the editor can draw is embedded; anything it cannot is linked.
      // A dropped PDF used to come in as a bare link, which looked like a
      // decision and was really just the image check being the only one there.
      const embeddable = embedKind(relPath) !== 'file'
      const label = path.basename(name)
      return {
        relPath,
        markdown: embeddable ? `![${label}](${markdownPath(relPath)})` : `[${label}](${markdownPath(relPath)})`
      }
    } catch (err) {
      return { error: (err as Error).message }
    }
  }

  // ------------------------------------------------------------------ tags

  /**
   * Rename a tag everywhere it appears, in both inline `#tag` form and in
   * frontmatter lists. Nested children come along: renaming `#work` also moves
   * `#work/admin`, which is the only behaviour that does not silently orphan
   * half the hierarchy.
   */
  async renameTag(from: string, to: string): Promise<{ notes: number }> {
    const clean = to.replace(/^#/, '').trim()
    if (!clean || !from) return { notes: 0 }

    let touched = 0

    for (const meta of [...this.notes.values()]) {
      if (!meta.tags.some((t) => isWithinTag(t, from))) continue
      let raw: string
      try {
        raw = await readNote(meta.path)
      } catch {
        continue
      }

      const next = editKeepingEndings(raw, (text) => renameTagIn(text, from, clean))
      if (next === raw) continue
      await writeNoteAtomic(meta.path, next)
      await this.reloadFile(meta.path)
      touched++
    }
    return { notes: touched }
  }
}

function shiftDay(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number)
  const next = new Date(y, m - 1, d + days)
  return toISODateLocal(next)
}

/** The search index as kept, or null when the file holds something MiniSearch cannot read back. */
function loadedSearch(json: string): MiniSearch<IndexedDoc> | null {
  try {
    return MiniSearch.loadJSON<IndexedDoc>(json, SEARCH_OPTIONS)
  } catch {
    return null
  }
}

function toISODateLocal(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
