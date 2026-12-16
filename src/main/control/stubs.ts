/**
 * Native surfaces a controlled app must not show.
 *
 * A dialog or a popup menu would appear on the user's screen and, worse, a
 * macOS popup menu runs its own event loop until dismissed, which would freeze
 * the control server mid-command. So each is logged instead and answered from
 * the terminal: `stone-ctl dialogs --answer …` queues what the next dialog
 * returns. Opening a link or revealing a file is logged, not done, for the same
 * reason, and so is a picture copied from main: a test must not change what the
 * user copied.
 */
import { clipboard, dialog, Menu, shell, type MenuItem } from 'electron'

export interface DialogRecord {
  kind: string
  title: string
  message: string
  detail: string
  answered: boolean
  answer: unknown
}

export interface ExternalRecord {
  kind: string
  target: string
}

export interface PopupItem {
  label: string
  role: string | null
  enabled: boolean
}

export const dialogLog: DialogRecord[] = []
export const externalLog: ExternalRecord[] = []
const answers: unknown[] = []
let lastPopup: Menu | null = null
export const popupLog: PopupItem[][] = []

export function queueAnswers(values: unknown[]): void {
  answers.push(...values)
}

function optionsOf(args: unknown[]): Record<string, unknown> {
  const options = args.find((a) => a && typeof a === 'object' && !('webContents' in (a as object)))
  return (options ?? {}) as Record<string, unknown>
}

function record(kind: string, args: unknown[]): { answered: boolean; answer: unknown; options: Record<string, unknown> } {
  const options = optionsOf(args)
  const answered = answers.length > 0
  const answer = answered ? answers.shift() : null
  dialogLog.push({
    kind,
    title: String(options.title ?? ''),
    message: String(options.message ?? options.buttonLabel ?? ''),
    detail: String(options.detail ?? ''),
    answered,
    answer
  })
  return { answered, answer, options }
}

function asPaths(answer: unknown): string[] {
  if (Array.isArray(answer)) return answer.map(String)
  return answer ? [String(answer)] : []
}

/** Replace a method, and say plainly if the object won't allow it. */
function replace(target: object, name: string, impl: unknown): void {
  try {
    Object.defineProperty(target, name, { value: impl, writable: true, configurable: true })
  } catch {
    ;(target as Record<string, unknown>)[name] = impl
  }
  if ((target as Record<string, unknown>)[name] !== impl) {
    console.error(`[stone-ctl] could not stub ${name}; it would show on screen`)
  }
}

function stubDialogs(): void {
  replace(dialog, 'showOpenDialog', async (...args: unknown[]) => {
    const { answer } = record('showOpenDialog', args)
    const filePaths = asPaths(answer)
    return { canceled: filePaths.length === 0, filePaths }
  })
  replace(dialog, 'showOpenDialogSync', (...args: unknown[]) => {
    const paths = asPaths(record('showOpenDialogSync', args).answer)
    return paths.length > 0 ? paths : undefined
  })
  replace(dialog, 'showSaveDialog', async (...args: unknown[]) => {
    const { answer } = record('showSaveDialog', args)
    return { canceled: !answer, filePath: answer ? String(answer) : '' }
  })
  replace(dialog, 'showSaveDialogSync', (...args: unknown[]) => {
    const { answer } = record('showSaveDialogSync', args)
    return answer ? String(answer) : undefined
  })
  const messageBox = (kind: string) => (...args: unknown[]) => {
    const { answered, answer, options } = record(kind, args)
    const fallback = typeof options.cancelId === 'number' ? options.cancelId : 0
    return { response: answered ? Number(answer) : fallback, checkboxChecked: false }
  }
  const box = messageBox('showMessageBox')
  replace(dialog, 'showMessageBox', async (...args: unknown[]) => box(...args))
  replace(dialog, 'showMessageBoxSync', (...args: unknown[]) => messageBox('showMessageBoxSync')(...args).response)
  replace(dialog, 'showErrorBox', (title: string, content: string) => {
    dialogLog.push({ kind: 'showErrorBox', title, message: content, detail: '', answered: false, answer: null })
  })
}

function stubShell(): void {
  replace(shell, 'openExternal', async (url: string) => {
    externalLog.push({ kind: 'openExternal', target: url })
  })
  replace(shell, 'openPath', async (target: string) => {
    externalLog.push({ kind: 'openPath', target })
    return ''
  })
  replace(shell, 'showItemInFolder', (target: string) => {
    externalLog.push({ kind: 'showItemInFolder', target })
  })
}

function stubClipboard(): void {
  replace(clipboard, 'writeImage', (image: Electron.NativeImage) => {
    const { width, height } = image.getSize()
    externalLog.push({ kind: 'clipboard.writeImage', target: `${width}×${height}` })
  })
}

function itemsOf(menu: Menu): PopupItem[] {
  return menu.items
    .filter((item) => item.type !== 'separator')
    .map((item) => ({ label: item.label, role: item.role ?? null, enabled: item.enabled }))
}

function stubPopups(): void {
  replace(Menu.prototype, 'popup', function (this: Menu, options?: Electron.PopupOptions) {
    lastPopup = this
    popupLog.push(itemsOf(this))
    options?.callback?.()
  })
}

export function popupItems(): PopupItem[] | null {
  return lastPopup ? itemsOf(lastPopup) : null
}

/** Click an item of the last popup menu by its label, as a person choosing it would. */
export function clickPopupItem(label: string, contents: Electron.WebContents): void {
  const item = lastPopup?.items.find((i: MenuItem) => i.label === label || i.role === label)
  if (!item) throw new Error(`The last popup menu has no item "${label}"`)
  lastPopup = null
  const role = item.role as string | undefined
  if (role && ['cut', 'copy', 'paste', 'selectAll', 'undo', 'redo', 'delete'].includes(role)) {
    ;(contents as unknown as Record<string, () => void>)[role]()
    return
  }
  item.click(undefined, undefined, contents)
}

export function installStubs(): void {
  stubDialogs()
  stubShell()
  stubClipboard()
  stubPopups()
}
