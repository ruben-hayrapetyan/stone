/**
 * The page's half of terminal control: what main asks the renderer through
 * `executeJavaScript`. Installed only when the window was opened for
 * `stone-ctl`, and every call returns a plain result rather than throwing,
 * because a rejection loses its message on the way back to main.
 */
import { useStone } from '../store'
import { COMMANDS } from '../commands'
import { activeEditor } from '../editor/insert'
import type { Aim } from '@shared/control-geometry'
import { hitPoint } from './hit'
import { parseTargetChain, TargetError } from './target'
import { boxOf, describeElement, resolve, snapshot } from './snapshot'
import { vaultSwitchOver } from '../lib/vault-switch'

type Reply = { ok: true; value: unknown } | { ok: false; error: string; kind: 'target' | 'app' }

const state = (): ReturnType<typeof useStone.getState> => useStone.getState()

/** Drop functions and anything else JSON can't carry. */
function plain(value: unknown): unknown {
  return value === undefined ? null : JSON.parse(JSON.stringify(value) ?? 'null')
}

function summary(): Record<string, unknown> {
  const s = state()
  return {
    ready: s.ready,
    vaultPath: s.vaultPath,
    view: s.view,
    activeRelPath: s.activeRelPath,
    activePane: s.activePane,
    panes: s.panes.map((pane) => ({
      active: pane.active,
      tabs: pane.tabs.map((tab) => ({ id: tab.id, relPath: tab.relPath, preview: tab.preview }))
    })),
    sidebarOpen: s.sidebarOpen,
    panelOpen: s.panelOpen,
    sidePanel: s.sidePanel,
    paletteOpen: s.paletteOpen,
    settingsOpen: s.settingsOpen,
    claudeOpen: s.claudeOpen,
    quickOpen: s.quickOpen,
    textRequest: s.textRequest ? { title: s.textRequest.title, value: s.textRequest.value ?? '' } : null,
    toasts: s.toasts.map(({ message, tone, count }) => ({ message, tone, count })),
    dirty: Object.entries(s.docs).filter(([, doc]) => doc.dirty).map(([relPath]) => relPath),
    notes: s.notes.length,
    folders: s.folders
  }
}

const handlers: Record<string, (...args: any[]) => unknown> = {
  ready: () => ({ ready: state().ready, vaultPath: state().vaultPath }),

  snapshot: (options: { interactiveOnly?: boolean; root?: string }) =>
    snapshot({
      interactiveOnly: Boolean(options.interactiveOnly),
      root: options.root ? resolve(parseTargetChain(options.root)) : undefined
    }),

  locate: (target: string, options: { aim?: Aim; hit?: boolean } = {}) => {
    const el = resolve(parseTargetChain(target))
    const box = boxOf(el)
    if (!options.hit) return { box, point: null }
    const aim = options.aim ?? 'center'
    let aimed = hitPoint(el, aim)
    if (!aimed.point) {
      el.scrollIntoView({ block: 'center', inline: 'nearest' })
      aimed = hitPoint(el, aim)
    }
    if (aimed.point) return { box: boxOf(el), point: aimed.point }
    const what = describeElement(el).trim()
    if (aimed.coveredBy instanceof HTMLElement) {
      throw new TargetError(`${what} is covered by ${describeElement(aimed.coveredBy).trim()}, so a click would land there`)
    }
    throw new TargetError(`${what} can't be seen: it is clipped, scrolled away or has no size`)
  },

  exists: (target: string) => {
    resolve(parseTargetChain(target))
    return true
  },

  text: (target: string) => resolve(parseTargetChain(target)).innerText,

  state: (keys: string[]) => {
    if (keys.length === 0) return summary()
    const s = state() as unknown as Record<string, unknown>
    return Object.fromEntries(keys.map((key) => [key, plain(s[key])]))
  },

  doc: (relPath: string | null) => {
    const path = relPath ?? state().activeRelPath
    if (!path) throw new TargetError('No note is open; open one, or name it: stone-ctl doc PATH')
    const doc = state().docs[path]
    const view = activeEditor()
    const selection = view ? view.state.selection.main : null
    return {
      relPath: path,
      content: doc?.content ?? null,
      dirty: doc?.dirty ?? false,
      selection: selection
        ? { from: selection.from, to: selection.to, line: view!.state.doc.lineAt(selection.head).number }
        : null,
      // Every cursor and selection, for multiple cursors; `selection` is only the main one.
      ranges: view ? view.state.selection.ranges.map((range) => ({ from: range.from, to: range.to })) : []
    }
  },

  /** Sets up an editor for a scenario without typing, so nothing the editor does on input runs. */
  select: (anchor: number, head: number, text: string | null) => {
    const view = activeEditor()
    if (!view) throw new TargetError('No editor has the caret; open a note or click into one first')
    const size = text?.length ?? view.state.doc.length
    if (Math.max(anchor, head) > size || Math.min(anchor, head) < 0) {
      throw new TargetError(`The editor's text is ${size} characters long; ${anchor}..${head} is outside it`)
    }
    view.dispatch({
      ...(text === null ? {} : { changes: { from: 0, to: view.state.doc.length, insert: text } }),
      selection: { anchor, head },
      userEvent: 'stone-ctl'
    })
    view.focus()
    return { from: Math.min(anchor, head), to: Math.max(anchor, head) }
  },

  commands: () => {
    const bindings = state().settings?.keybindings ?? {}
    return COMMANDS.map((command) => ({
      id: command.id,
      label: typeof command.label === 'function' ? command.label({ query: '' }) : command.label,
      group: command.group,
      keys: bindings[command.id] ?? command.defaultKeys,
      paletteHidden: Boolean(command.paletteHidden)
    }))
  },

  run: async (id: string, query: string) => {
    const command = COMMANDS.find((c) => c.id === id)
    if (!command) throw new TargetError(`No command "${id}"; \`stone-ctl commands\` lists them`)
    // Answering before the work was done let a vault switch's reload land after stone-ctl stopped looking
    // (decision 133).
    await command.run({ query })
    return { id }
  },

  call: async (action: string, args: unknown[]) => {
    const fn = (state() as unknown as Record<string, unknown>)[action]
    if (typeof fn !== 'function') throw new TargetError(`The store has no action "${action}"`)
    return plain(await (fn as (...a: unknown[]) => unknown)(...args))
  },

  toastsSince: (lastId: number) =>
    state()
      .toasts.filter((toast) => toast.id > lastId)
      .map(({ id, message, tone, action }) => ({ id, message, tone, ...(action ? { action: action.label } : {}) })),

  /** Answers once a vault switch the last action began has failed; one that worked takes the page with it. */
  vaultSwitchOver: () => vaultSwitchOver(),

  lastToastId: () => state().toasts.reduce((max, toast) => Math.max(max, toast.id), 0),

  settle: () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))
}

async function invoke(name: string, args: unknown[]): Promise<Reply> {
  const handler = handlers[name]
  if (!handler) return { ok: false, error: `No control function "${name}"`, kind: 'app' }
  try {
    return { ok: true, value: await handler(...args) }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    const kind = error instanceof TargetError ? 'target' : 'app'
    return { ok: false, error: message, kind }
  }
}

export function installControlBridge(): void {
  ;(window as unknown as { __stoneControl: unknown }).__stoneControl = { invoke }
}
