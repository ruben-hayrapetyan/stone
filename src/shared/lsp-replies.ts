import type { LspRange } from './lsp-edits'

/**
 * Reading what a language server answers to go to definition, find
 * references and quick fix (PROGRESS.md decision 100), each of which LSP lets
 * a server answer in more than one shape.
 */

export interface LspLocation {
  uri: string
  range: LspRange
}

type Link = { targetUri: string; targetRange: LspRange; targetSelectionRange?: LspRange }

/** A location, a list of them, or links to them, as one list; a link's place is its name, not its whole body. */
export function locationsOf(reply: LspLocation | (LspLocation | Link)[] | null): LspLocation[] {
  if (!reply) return []
  const all = Array.isArray(reply) ? reply : [reply]
  return all.map((place) => ('targetUri' in place ? { uri: place.targetUri, range: place.targetSelectionRange ?? place.targetRange } : place))
}

interface ActionLike {
  title: string
  isPreferred?: boolean
  disabled?: { reason: string }
}

/** The fixes worth offering, the server's preferred ones first, each kept whole to be carried out later. */
export function actionsOf<T extends ActionLike>(reply: T[] | null): { title: string; action: T }[] {
  if (!reply) return []
  const usable = reply.filter((action) => !action.disabled)
  const ordered = [...usable.filter((action) => action.isPreferred), ...usable.filter((action) => !action.isPreferred)]
  return ordered.map((action) => ({ title: action.title, action }))
}
