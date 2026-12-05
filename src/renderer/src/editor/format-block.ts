import { blockAt, formatterFor, withBody, type CodeBlock } from '@shared/code-format'
import { languageIdOf } from '@shared/lsp-docs'
import { isDocTarget, useStone } from '../store'
import { describeError } from '../lib/errors'
import { activeEditor } from './insert'

/**
 * VS Code's Format Document, for the code block the caret is in: its code goes
 * through the formatter set for its language and comes back in one undoable
 * change. The block is left alone if it was edited while the formatter ran.
 */
/**
 * The block's code as its language server formats it, when no formatter
 * command is set for the language (PROGRESS.md decision 100); null to use the
 * command, or to say none is set.
 */
async function formatWithServer(block: CodeBlock, notePath: string | null): Promise<string | null> {
  const settings = useStone.getState().settings
  const langId = languageIdOf(block.lang.trim().split(/\s+/)[0] ?? '')
  if (!settings?.languageServers || !notePath || !langId || formatterFor(block.lang, settings.codeFormatters)) return null
  return await window.stone.lsp.format({ notePath, langId, code: block.body })
}

export async function formatBlockAtCaret(): Promise<void> {
  const { toast, activeRelPath } = useStone.getState()
  const view = activeEditor()
  if (!view) {
    toast('Open a note with a code block first.')
    return
  }
  const lines = view.state.doc.toString().split('\n')
  const block = blockAt(lines, view.state.doc.lineAt(view.state.selection.main.head).number - 1)
  if (!block) {
    toast('Put the caret in a code block to format it.')
    return
  }
  const notePath = activeRelPath && !isDocTarget(activeRelPath) ? activeRelPath : null
  let formatted: string
  try {
    formatted = (await formatWithServer(block, notePath)) ?? (await window.stone.code.format({ lang: block.lang, code: block.body, notePath }))
  } catch (error) {
    toast(describeError(error), 'error')
    return
  }
  const before = lines.slice(block.start, block.end + 1)
  const doc = view.state.doc
  if (doc.lines <= block.end) return
  const from = doc.line(block.start + 1).from
  const to = doc.line(block.end + 1).to
  if (doc.sliceString(from, to) !== before.join('\n')) {
    toast('The block changed while it was being formatted, so it was left as it is.')
    return
  }
  const insert = withBody(before, { ...block, start: 0, end: block.end - block.start }, formatted)
  if (insert !== before.join('\n')) view.dispatch({ changes: { from, to, insert }, userEvent: 'input.format' })
}
