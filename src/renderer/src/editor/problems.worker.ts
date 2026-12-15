import { noteProblems, problemLookup, type Anchored, type Problem, type ProblemLookup } from '@shared/problems'

type FrontmatterError = { message: string; line: number } | null

/** The vault's names, headings and block ids, sent when they change; or a note's text to check against them. */
export type ProblemsAsked =
  | { kind: 'vault'; notes: Anchored[]; savedViews: string[] }
  | { kind: 'check'; id: number; text: string; frontmatterError: FrontmatterError; relPath: string }

export interface ProblemsAnswer {
  id: number
  problems: Problem[]
}

let lookup: ProblemLookup = problemLookup([], [])

// A note's problems are found here, so the 150 ms a 60,000-line note takes does not hold up the page (decision 655).
self.onmessage = ({ data }: MessageEvent<ProblemsAsked>) => {
  if (data.kind === 'vault') {
    lookup = problemLookup(data.notes, data.savedViews)
    return
  }
  const answer: ProblemsAnswer = {
    id: data.id,
    problems: noteProblems(data.text, lookup, data.frontmatterError, data.relPath)
  }
  self.postMessage(answer)
}
