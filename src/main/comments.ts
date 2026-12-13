import fs from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
import type { Comment } from '@shared/types'
import { withoutByteOrderMark } from '@shared/line-endings'
import { oneAtATime } from '@shared/one-at-a-time'

/**
 * Comments.
 *
 * The one piece of Stone's data that deliberately does not live in the markdown
 * file. A comment is a conversation *about* a note, not part of it — writing it
 * inline would change the document every time someone annotated it, and would
 * show up as noise in every other editor the vault is opened in.
 *
 * They live in `.stone/comments.json` inside the vault, so they travel with it
 * through whichever sync engine is replicating the folder.
 */

function commentsFile(vaultPath: string): string {
  return path.join(vaultPath, '.stone', 'comments.json')
}

const UNREADABLE = ".stone/comments.json could not be read, so Stone won't change it until it is fixed."

/**
 * Every comment, for a change. A file that does not parse as a list is refused rather than read as none, as an
 * unreadable settings.json is: the change was written in place of every comment the file held (decision 269).
 */
async function readForChange(vaultPath: string): Promise<Comment[]> {
  const raw = await fs.readFile(commentsFile(vaultPath), 'utf8').catch(() => '')
  if (!raw.trim()) return []
  let parsed: unknown
  try {
    parsed = JSON.parse(withoutByteOrderMark(raw))
  } catch {
    throw new Error(UNREADABLE)
  }
  if (!Array.isArray(parsed)) throw new Error(UNREADABLE)
  return parsed as Comment[]
}

/** Every comment, for showing: a file that cannot be read shows none. */
async function readAll(vaultPath: string): Promise<Comment[]> {
  return readForChange(vaultPath).catch(() => [])
}

// One change at a time: each reads the whole list and writes it back through one temporary file, so two at once
// failed when the first had moved that file into place, or the later wrote over the earlier's change (decision 469).
const inTurn = oneAtATime()

async function writeAll(vaultPath: string, comments: Comment[]): Promise<void> {
  const file = commentsFile(vaultPath)
  await fs.mkdir(path.dirname(file), { recursive: true })
  const tmp = `${file}.tmp`
  await fs.writeFile(tmp, JSON.stringify(comments, null, 2), 'utf8')
  await fs.rename(tmp, file)
}

export async function listComments(vaultPath: string, relPath: string): Promise<Comment[]> {
  const all = await readAll(vaultPath)
  return all
    .filter((c) => c.relPath === relPath)
    .sort((a, b) => a.createdAt - b.createdAt)
}

export function addComment(vaultPath: string, relPath: string, anchor: string, body: string): Promise<Comment> {
  const comment: Comment = {
    id: crypto.randomUUID(),
    relPath,
    anchor: anchor.slice(0, 400),
    body: body.trim(),
    createdAt: Date.now(),
    resolved: false
  }
  return inTurn(async () => {
    const all = await readForChange(vaultPath)
    all.push(comment)
    await writeAll(vaultPath, all)
    return comment
  })
}

export function updateComment(
  vaultPath: string,
  id: string,
  patch: Partial<Pick<Comment, 'body' | 'resolved'>>
): Promise<Comment | null> {
  return inTurn(async () => {
    const all = await readForChange(vaultPath)
    const index = all.findIndex((c) => c.id === id)
    if (index === -1) return null
    all[index] = { ...all[index], ...patch }
    await writeAll(vaultPath, all)
    return all[index]
  })
}

export function removeComment(vaultPath: string, id: string): Promise<boolean> {
  return inTurn(async () => {
    const all = await readForChange(vaultPath)
    const next = all.filter((c) => c.id !== id)
    if (next.length === all.length) return false
    await writeAll(vaultPath, next)
    return true
  })
}

/**
 * Move the comments of each note in `moves` to its new path. They are kept by path, so a renamed note's panel
 * showed none of them; they now go with the note, as its versions do (decision 268).
 */
export function carryComments(vaultPath: string, moves: Map<string, string>): Promise<void> {
  return inTurn(async () => {
    const all = await readForChange(vaultPath)
    const next = all.map((comment) => ({ ...comment, relPath: moves.get(comment.relPath) ?? comment.relPath }))
    if (next.some((comment, index) => comment.relPath !== all[index].relPath)) await writeAll(vaultPath, next)
  })
}

/** Drop every comment attached to a note that no longer exists. */
export function pruneComments(vaultPath: string, livePaths: Set<string>): Promise<number> {
  return inTurn(async () => {
    const all = await readForChange(vaultPath)
    const next = all.filter((c) => livePaths.has(c.relPath))
    if (next.length === all.length) return 0
    await writeAll(vaultPath, next)
    return all.length - next.length
  })
}
