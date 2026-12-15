import { noteProblems, type Anchored, type Problem } from '@shared/problems'
import type { NoteMeta } from '@shared/types'
import { useStone } from '../store'
import { currentLookup, viewNames } from '../problems-state'
import ProblemsWorker from './problems.worker?worker&inline'
import type { ProblemsAnswer, ProblemsAsked } from './problems.worker'

/**
 * One worker finds the open notes' problems as they are typed (decision 655), as the Git gutter's diffs are found
 * (decision 138): in a 60,000-line note the check held the page for 150 ms after every pause in typing. The worker
 * keeps its own copy of what links are checked against, sent again whenever the vault's notes or saved views change.
 * Should it fail, the checks run in the page: slower, but the marks stay right.
 */

type Check = Extract<ProblemsAsked, { kind: 'check' }>

let worker: Worker | null = null
let failed = false
let nextId = 1
let sent: { notes: NoteMeta[]; views: unknown } | null = null
const waiting = new Map<number, { asked: Check; answer: (problems: Problem[]) => void }>()

const inPage = (asked: Check): Problem[] =>
  noteProblems(asked.text, currentLookup(), asked.frontmatterError, asked.relPath)

/** Only what a link is checked against, rather than every note's whole entry. */
const anchorsOf = (note: NoteMeta): Anchored => ({
  relPath: note.relPath,
  title: note.title,
  aliases: note.aliases,
  headings: note.headings.map((heading) => ({ text: heading.text })),
  blocks: note.blocks.map((block) => ({ id: block.id }))
})

export function problemsOffThePage(
  text: string,
  relPath: string,
  frontmatterError: Check['frontmatterError']
): Promise<Problem[]> {
  const asked: Check = { kind: 'check', id: nextId++, text, frontmatterError, relPath }
  if (failed) return Promise.resolve(inPage(asked))
  return new Promise((answer) => {
    const to = started()
    sendVault(to)
    waiting.set(asked.id, { asked, answer })
    to.postMessage(asked)
  })
}

function sendVault(to: Worker): void {
  const { notes, settings } = useStone.getState()
  const views = settings?.savedViews ?? []
  if (sent && sent.notes === notes && sent.views === views) return
  sent = { notes, views }
  const vault: ProblemsAsked = { kind: 'vault', notes: notes.map(anchorsOf), savedViews: viewNames(views) }
  to.postMessage(vault)
}

function started(): Worker {
  if (worker) return worker
  worker = new ProblemsWorker()
  worker.onmessage = ({ data }: MessageEvent<ProblemsAnswer>) => {
    waiting.get(data.id)?.answer(data.problems)
    waiting.delete(data.id)
  }
  worker.onerror = () => {
    failed = true
    for (const { asked, answer } of waiting.values()) answer(inPage(asked))
    waiting.clear()
  }
  return worker
}
