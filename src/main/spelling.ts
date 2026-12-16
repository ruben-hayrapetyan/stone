import { BrowserWindow, ipcMain, Menu, type MenuItemConstructorOptions, type WebContents } from 'electron'
import { pictureItems } from './picture-menu'

interface ContextCommand {
  id: string
  label: string
}

/** The commands the page offered for what is being right-clicked, until its menu opens. */
const offered = new WeakMap<WebContents, ContextCommand[]>()

/**
 * The page offers commands for what is being right-clicked as the click lands, ahead of the menu, which has them
 * after its editing items: a table cell's rows and columns (decision 605). They run as a menu bar item does.
 */
export function acceptContextCommands(): void {
  ipcMain.on('menu:context-commands', (event, commands: unknown) => {
    const sane = Array.isArray(commands)
      ? commands.filter((c): c is ContextCommand => typeof c?.id === 'string' && typeof c?.label === 'string')
      : []
    offered.set(event.sender, sane)
  })
}

/**
 * The right-click menu for a misspelled word.
 *
 * Chromium already finds the misspellings — `webPreferences.spellcheck` turns
 * that on, and macOS lends its own dictionaries — but Electron ships no menu to
 * act on them. Without this the red underline is decoration: there is nowhere
 * to accept a correction or teach the dictionary a word, which is most of what
 * a spellchecker is for.
 *
 * The editing items come along because a context menu inside a text field that
 * offers no Cut or Paste reads as broken, and the renderer has no way to draw a
 * native one.
 */
export function registerSpellingMenu(contents: WebContents): void {
  contents.on('context-menu', (_event, params) => {
    const { editFlags, isEditable, misspelledWord, selectionText } = params
    const win = BrowserWindow.fromWebContents(contents)
    // A picture a block drew comes first, as a browser puts what was clicked on before the editing items.
    const items: MenuItemConstructorOptions[] = params.mediaType === 'image' ? pictureItems(params.srcURL, win) : []
    if (items.length > 0) items.push({ type: 'separator' })

    if (misspelledWord) {
      for (const suggestion of params.dictionarySuggestions.slice(0, 6)) {
        items.push({ label: suggestion, click: () => contents.replaceMisspelling(suggestion) })
      }
      // A word the dictionary cannot guess at still deserves the row that says
      // so, rather than a menu that opens onto "Add to dictionary" alone.
      if (params.dictionarySuggestions.length === 0) {
        items.push({ label: 'No spelling suggestions', enabled: false })
      }
      items.push(
        { type: 'separator' },
        {
          label: `Add “${misspelledWord}” to dictionary`,
          click: () => contents.session.addWordToSpellCheckerDictionary(misspelledWord)
        },
        { type: 'separator' }
      )
    }

    if (isEditable || selectionText) {
      items.push(
        { role: 'cut', enabled: editFlags.canCut },
        { role: 'copy', enabled: editFlags.canCopy },
        { role: 'paste', enabled: editFlags.canPaste },
        { type: 'separator' },
        { role: 'selectAll', enabled: editFlags.canSelectAll }
      )
    }

    const commands = offered.get(contents) ?? []
    offered.delete(contents)
    if (commands.length > 0) {
      if (items.length > 0) items.push({ type: 'separator' })
      for (const { id, label } of commands) items.push({ label, click: () => contents.send('menu:invoke', id) })
    }

    // Right-clicking the page background is not a request for an empty menu.
    if (items.length === 0) return

    Menu.buildFromTemplate(items).popup(win ? { window: win } : undefined)
  })
}
