# Stone vs VS Code: creating, renaming, moving, duplicating and deleting files and folders

Auditor area: file and folder management in the sidebar tree and the menus, commands and keys around it.

How to read the repro lines:
- `stone-ctl` means `STONE_CTL_DIR=<audit>/files-session node scripts/stone-ctl.mjs`, run from the repo root.
- Fixture vault: `<audit>/files-vault`, which started as `Projects/Website.md` (H1 `# Website`, links `[[Draft]]`), `Projects/Ideas/Draft.md` (links `[[Website]]`), `Archive/Old.md`, `Inbox.md` (links `[[Website]]` and `[Old](Archive/Old.md)`) and an empty `Empty/` folder.
- Launched with `stone-ctl launch --no-build --fresh --vault <fixture vault>`.
- In `stone-ctl type`, the text must end in a real newline to press Enter. A literal `\n` is typed as two characters (see stone-ctl problems).
- Refs such as `e48` come from the `snapshot` just before. The rows are named by `css=[data-treerow][data-tip^='<label>']` where possible.

Why Stone feels so much worse than VS Code here comes down to five design choices. Most findings below follow from one of them:
1. **Nothing is named at creation.** Every "new note" path writes `Untitled.md` to disk straight away and leaves you to rename it later, in a different place (the title field or a modal). VS Code asks for the name inline, in the tree, in the right folder, before anything exists.
2. **A folder is also a page.** Clicking a folder's name, pressing Enter on it, or creating a folder writes a `Folder/Folder.md` "folder note" to disk. VS Code just expands the folder.
3. **The tree shows each note's H1 title, not its filename.** Rename, duplicate, collision messages and sort order all work on filenames, so what you see and what happens on disk drift apart.
4. **No selection model and no keyboard or undo layer.** There is no F2, no Delete, no Cmd+Z, no multi-select, and no palette commands for file operations. Everything goes through a right-click menu and a modal dialog.
5. **Path changes don't update open tabs.** After a folder rename or a move, tabs keep the old path and later saves re-create the old file.

---

## Findings (most important first)

### 1. New notes are never named when you create them, and the first keystrokes after creating one are lost
- Severity: high
- Stone: Every way to create a note (sidebar "New page", the tab strip "+", Mod+N / File > Create a note / palette `new-note`, the hover "+" on a folder, folder menu "New note here", empty-state "New note") writes a file called `Untitled.md` (then `Untitled 2.md`, `Untitled 3.md`, ...) to disk immediately and opens it. Focus does not go to the title field or the editor:
  - After Mod+N, `document.activeElement` is `<body>`. Typing "Groceries" straight away goes nowhere: the note stays `Untitled 3`, with an empty body and an unchanged title.
  - After clicking "New page", focus stays on the "New page" button. Typing "Meeting notes" did not name the note. The space in it re-pressed the button and created a second note, `Notes/Untitled 2.md`.
  - The same happens with the tab strip "+": focus stays on `tabstrip__new`.
  - To name the note you have to find and click the big title field, select all, type, and press Enter. That is a rename of a file that already exists, and it hits finding 8.
  - Abandoned attempts leave `Untitled`, `Untitled 2`, `Untitled 3` files behind. After the session, the vault had five "Untitled" tabs open, all labelled "Untitled", "Untitled 2", etc.
- VS Code: New File puts an inline name box in the explorer, inside the target folder. Nothing is written until you press Enter, and Escape cancels with no file left behind. The file then opens with the caret in the editor. Ctrl+N gives an untitled buffer that is not on disk until you save, and typing goes straight into it.
- Repro:
  ```
  stone-ctl call openNote '"Projects/Ideas/Draft.md"'
  stone-ctl press Mod+N
  stone-ctl type "Groceries"
  stone-ctl doc            # relPath Projects/Ideas/Untitled.md, content "" (typing lost)
  stone-ctl eval "document.activeElement.className"   # "" = body
  stone-ctl click "label=New page"   # with Notes/Untitled.md active
  stone-ctl eval "document.activeElement.outerHTML.slice(0,80)"  # the New page button
  stone-ctl type "Meeting notes"
  stone-ctl tree           # Notes/Untitled.md AND Notes/Untitled 2.md, no "Meeting notes"
  ```
- Screenshot: `<audit>/shots/files-02-newpage.png` (new note: no name prompt, focus left on "New page")
- Source:
  - `src/renderer/src/store.ts:1280-1297`: `createNote` always passes the title `'Untitled'`, then calls `openNote` and never focuses the title or the editor.
  - `src/renderer/src/components/Sidebar.tsx:997, 1111, 1146, 912`: every entry point is `createNote('Untitled', ...)`.
  - `src/main/vault/fs.ts:658` `uniquePath` adds " 2", " 3", ...

### 2. Clicking a folder's name, or pressing Enter on it, writes a file into that folder and does not expand it; creating a folder also writes a file
- Severity: high
- Stone: Clicking a folder's name in the tree, which is how you expand a folder in VS Code, does not expand it. It opens the folder's "folder note" and, if that note doesn't exist, writes it to disk first:
  - `Archive/Archive.md` (`# Archive`) appeared, a tab opened, and the folder stayed collapsed.
  - Enter and Space on a focused folder row do the same: `Empty/Empty.md` was created.
  - "New folder" writes `Clients/Clients.md` as well as making the folder. Typing `a/b` writes both `a/a.md` and `a/b/b.md`.
  - The tooltip ("its folder note is written on first open") is the only warning.
  - These hidden files are left out of the tree and the folder's child count: `Clients` shows `0` while it contains `Clients.md`. The page count in the footer goes up, though (4 → 10 → 18 pages).
  - Only the small chevron expands a folder.
  - Users who browse the tree like an explorer quietly fill the vault with extra `.md` files. Those files then show up in other tools, git and sync.
- VS Code: a single click on a folder toggles it, Enter toggles it, and New Folder creates an empty folder and nothing else.
- Repro:
  ```
  stone-ctl click "text=Archive"
  stone-ctl tree                    # Archive/Archive.md now exists
  stone-ctl state activeRelPath     # "Archive/Archive.md"
  stone-ctl snapshot | grep "Expand Archive"   # still (collapsed)
  # keyboard: focus a folder row, then Enter
  stone-ctl press ArrowDown ... (to "Empty") ; stone-ctl press Enter ; stone-ctl tree   # Empty/Empty.md
  stone-ctl click "label=New folder" ; stone-ctl type 'Clients
  ' ; stone-ctl tree                # Clients/ AND Clients/Clients.md
  ```
- Screenshot: `<audit>/shots/files-07-folder-click-writes-note.png`
- Source:
  - `src/renderer/src/components/Sidebar.tsx:283-293`: the folder label button calls `onOpenFolder`; only the twisty toggles.
  - `src/renderer/src/lib/tree-keys.ts:91-101`: Enter/Space click `.treerow__label`, which opens the folder note.
  - `src/renderer/src/store.ts:1310-1328`: `openFolderNote` calls `folders.note`, which writes the file.
  - `src/main/vault/store.ts:1083-1087`: `createFolder` calls `ensureFolderNote` for each new segment.
  - `src/renderer/src/components/Sidebar.tsx:240`: the count excludes the folder note.

### 3. The tree shows each note's H1 heading, not its filename, so renames look like they did nothing and duplicates look identical
- Severity: high
- Stone: A note's label in the tree, its sort position and its "Duplicate" name all come from its first `# Heading` (or frontmatter `title`), not its filename. The tabs, the title field and the rename dialog use the filename. So:
  - Renaming `Projects/Website.md` to "Site" via the context menu: the file on disk becomes `Site.md` and the tab and title field say "Site", but **the tree row still reads "Website"**, as if the rename failed.
  - "Duplicate" on that row (filename `Site.md`) creates `Website copy.md`, named after the heading, not the file. The tree then shows **three identical "Website" rows** (Site.md, Website copy.md, and the stray copy from finding 4). The only way to tell them apart is to open each one's rename dialog.
  - Error messages use filenames the user can't see. Dragging the row labelled "Journal" onto the `Journal` folder fails with `"Untitled.md" already exists there.`
  - Sort order follows the heading, so a renamed file doesn't move to its new alphabetical place.
- VS Code: the explorer label is always the filename, so rename, duplicate ("Website copy.md") and sort all agree with what's on disk.
- Repro:
  ```
  stone-ctl click "css=[data-treerow][data-tip^='Website']" --right
  stone-ctl click "text=Rename" ; stone-ctl press Mod+A ; stone-ctl type 'Site
  '
  stone-ctl tree                                   # Projects/Site.md
  stone-ctl snapshot | grep -E 'treeitem "Website"|Note title'   # tree "Website", title "Site"
  stone-ctl click "css=[data-treerow][data-tip^='Website']" --right ; stone-ctl click "text=Duplicate"
  stone-ctl tree                                   # Projects/Website copy.md (copy of Site.md)
  ```
- Screenshot:
  - `<audit>/shots/files-11-renamed-label-stale.png` (tab and title "Site", tree "Website")
  - `<audit>/shots/files-16-folder-rename-resurrects.png` (two "Website" rows under Work)
- Source:
  - `src/main/vault/parse.ts:190-192`: `title` is the frontmatter title, else the first heading, else the name.
  - `src/renderer/src/components/Sidebar.tsx:32-38, 197`: the row shows `displayTitle(note)`, which is `note.title`.
  - `Sidebar.tsx:132-133`: sorting by `displayTitle`.
  - `src/main/ipc.ts:420`: duplicate is named `${note.title} copy`.

### 4. Renaming a folder, or moving a note, leaves open tabs on the old path, and editing one re-creates the old file
- Severity: high (silent data split)
- Stone: Renaming a folder doesn't update the tabs of notes inside it, and moving a note doesn't update its other tabs. The tab keeps editing the old path and autosave writes it there, re-creating the old folder.
  - Rename `Notes` to `Journal` while `Notes/Untitled.md` is open. Then type " typed after rename". The disk now has **both** `Journal/Untitled.md` (without the edit) and a re-created `Notes/Untitled.md` (with the edit). The tree shows both folders.
  - The same happened renaming `Projects` to `Work`: a stale `Projects/Site.md` came back.
  - A background tab of a note moved via "Move to" (`Notes/Escaped name.md`) shows an empty document marked "Saved" for a file that no longer exists.
  - There is no toast or warning at any point.
- VS Code: renaming or moving a file or folder updates every open editor to the new path (and its dirty state), so nothing is ever written back to the old location.
- Repro:
  ```
  printf '# Journal\n\nfirst line\n' > <vault>/Notes/Untitled.md
  stone-ctl call openNote '"Notes/Untitled.md"'
  stone-ctl snapshot   # find the Notes treeitem ref, e.g. eNN
  stone-ctl click eNN --right ; stone-ctl click "text=Rename folder" ; stone-ctl press Mod+A ; stone-ctl type 'Journal
  '
  stone-ctl state activeRelPath          # still "Notes/Untitled.md"
  stone-ctl click "css=.cm-content" ; stone-ctl press Mod+End ; stone-ctl type ' typed after rename'
  ls -R <vault>/Notes <vault>/Journal    # both exist; edit only in Notes/
  ```
- Screenshot:
  - `<audit>/shots/files-16-folder-rename-resurrects.png` (Projects/ re-created next to Work/)
  - `<audit>/shots/files-17-stale-tab.png` (stale "Escaped name" tab under `Notes /`)
- Source:
  - `src/renderer/src/components/Sidebar.tsx:931-933`: folder rename calls `folders.rename` and then `refreshVault`, and never touches `panes`/`docs`.
  - `src/renderer/src/store.ts:1368-1377`: `moveNote` only opens the new path and doesn't rewrite the existing tabs, unlike `renameNote` at 1345-1366.

### 5. Deleting a folder: no confirmation, no undo, and it can't be restored from Stone's Trash
- Severity: high
- Stone: "Move folder to trash" on `Archive` (3 notes inside) runs at once, with no confirmation and no Undo on the toast. The folder goes to `.trash/Archive <timestamp>/`, but **the Trash view (`view-trash`) only lists single files**, so the deleted folder isn't shown and can't be restored from the app. Trash showed "1 note" (an earlier single note) and nothing about the 3 notes in `Archive`. Deleting a single note likewise has no confirmation and no Undo, though it can be restored from Trash.
- VS Code: Delete asks for confirmation ("Are you sure you want to delete 'Archive' and its contents? You can restore from the Trash"). Cmd+Z in the explorer undoes it, and the OS Trash restores folders.
- Repro:
  ```
  stone-ctl click "text=Archive" --right ; stone-ctl click "text=Move folder to trash"
  # -> toast "Folder moved to the vault trash.", no dialog
  stone-ctl tree | grep -i archive    # .trash/Archive 2026-...T22-14-32/{Archive,Inbox,Old}.md
  stone-ctl run view-trash ; stone-ctl shot ...   # Trash lists only ".dotnote", "1 note"
  ```
- Screenshot: `<audit>/shots/files-15-trash.png`
- Source:
  - `src/main/vault/fs.ts:219`: `listTrash` skips anything that is not a `.md` file (`if (!entry.isFile() ...) continue`).
  - `src/renderer/src/components/Sidebar.tsx:940-951`: the folder delete runs with no confirmation.
  - `src/renderer/src/store.ts:1330-1343`: `deleteNote` has no confirm and no undo (it also has no try/catch).

### 6. Drag and drop only covers "note onto a folder row"
- Severity: high
- Stone: Dragging a note onto a folder row works and shows a highlight. Everything else does nothing, with no feedback:
  - Dragging a note to empty tree space does not move it to the vault root.
  - Dropping onto another note does not move it into that note's folder.
  - Folders can't be dragged at all (`drag` reports `html:false`: the row isn't `draggable`).
  - A collapsed folder doesn't expand while you hover over it, so a nested target has to be expanded before you start dragging.
  - After a successful drop, the target folder stays collapsed, so the note disappears from view. The moved note is also opened, replacing the note you were reading.
  - Folders also can't be moved any other way: the folder context menu has no "Move to".
- VS Code: drag any file or folder onto a folder, onto a file (it goes into that file's folder), or onto empty space (it goes to the root). Hovering over a collapsed folder expands it, and the result is revealed and selected. Cmd+Z undoes the move.
- Repro:
  ```
  stone-ctl drag "css=[data-treerow][data-tip^='Inbox']" "css=[data-treerow]:has([aria-label='Expand Archive'])"   # works; Archive stays collapsed; Inbox opens
  stone-ctl drag "css=[data-treerow][data-tip^='Untitled']" "100,640"          # empty tree space: nothing
  stone-ctl drag "css=[data-treerow][data-tip^='Untitled']" "css=[data-treerow][data-tip^='Website']"  # onto a note: nothing
  stone-ctl drag "css=[data-treerow]:has([aria-label='Expand Archive'])" "css=[data-treerow]:has([aria-label='Collapse Clients'])"  # {"html":false}, nothing
  stone-ctl click "text=Projects" --right ; stone-ctl snapshot   # folder menu has no "Move to"
  ```
- Screenshot: `<audit>/shots/files-10-after-drag-move.png`
- Source:
  - `src/renderer/src/components/Sidebar.tsx:244-265`: only folder rows have `onDragOver`/`onDrop`, and only for `text/stone-note`.
  - `Sidebar.tsx:176-190`: only `NoteRow` is `draggable`.
  - `Sidebar.tsx:1145`: `onDropNote` doesn't expand the target.
  - `src/renderer/src/store.ts:1372`: `moveNote` calls `openNote(next)`.

### 7. No keyboard file operations, no undo, and no palette commands for files
- Severity: high
- Stone: With a tree row focused:
  - F2, Delete, Backspace, Cmd+Backspace and Enter-to-rename do nothing.
  - Typing a letter doesn't jump to a matching row: pressing `i` stays on "Empty", it doesn't go to "Inbox".
  - Cmd+Z (and Edit > Undo) doesn't undo a move.
  - Rename exists only as a context-menu item that opens a **modal dialog** in the middle of the window. The caret sits at the end of the name instead of the name being selected.
  - The command palette has no commands for rename, move, delete, duplicate, new folder, reveal in sidebar, or collapse all. File > has only "Create a note".
  - Only arrows, Home/End and Left/Right expand/collapse work, and Enter/Space open (see finding 2 for folders).
- VS Code:
  - F2 or Enter renames inline in the tree, with the basename pre-selected.
  - Cmd+Backspace / Delete deletes.
  - Cmd+Z / Shift+Cmd+Z undo and redo file operations.
  - Typing jumps to a matching row (type-to-navigate or filter).
  - All of these are also palette commands ("File: Rename", "Delete", "New Folder", "Reveal Active File in Explorer", "Collapse Folders in Explorer").
- Repro:
  ```
  stone-ctl eval "(()=>{const r=[...document.querySelectorAll('[data-treerow]')].find(e=>e.textContent.includes('Inbox'));r.focus()})()"
  stone-ctl press F2 ; stone-ctl snapshot | grep -i dialog      # nothing
  stone-ctl press Delete ; stone-ctl press Backspace ; stone-ctl press Mod+Backspace ; stone-ctl tree | grep Inbox   # still there
  stone-ctl press i ; stone-ctl eval "document.activeElement.textContent"   # unchanged
  stone-ctl press Mod+Z ; stone-ctl menu "&Edit > Undo" ; stone-ctl tree    # move not undone
  stone-ctl commands | grep -iE "rename|move|delete|trash|duplicate|folder|reveal|collapse"   # none for files
  stone-ctl click "css=[data-treerow][data-tip^='Website']" --right ; stone-ctl click "text=Rename"
  stone-ctl eval "(()=>{const i=document.activeElement;return [i.value,i.selectionStart,i.selectionEnd]})()"   # ["Website",7,7]
  ```
- Screenshot: `<audit>/shots/files-09-rename-dialog.png`
- Source:
  - `src/renderer/src/lib/tree-keys.ts:52-107`: the switch handles only arrows, Home/End and Enter/Space (`default: return`).
  - `src/renderer/src/components/Sidebar.tsx:822-836`: rename goes through `askText`, a modal.

### 8. Renaming from the title field: Escape saves the rename instead of cancelling, and Enter shows a false error
- Severity: medium
- Stone: The title field is the main way to name a new note (finding 1), and both of its keys misbehave:
  - Typing a new title and pressing **Escape renames the file anyway**: "Escaped name" was written as `Notes/Escaped name.md`.
  - Pressing **Enter** renames the file and then shows a red error toast: *"Meeting notes.md" is no longer there. Something outside Stone may have moved or deleted it — rebuilding the vault index will resync the list.* The error is false: the rename worked.
  - After Enter, focus drops to `<body>` rather than moving into the note body.
- VS Code: in the inline rename box, Escape cancels and Enter commits once.
- Repro:
  ```
  stone-ctl click "label=Note title" ; stone-ctl press Mod+A ; stone-ctl type "Escaped name" ; stone-ctl press Escape
  stone-ctl tree        # Notes/Escaped name.md
  stone-ctl click "label=Note title" ; stone-ctl press Mod+A ; stone-ctl type "Meeting notes" ; stone-ctl press Enter
  # -> toast (error): "Meeting notes.md" is no longer there...
  ```
- Screenshot: `<audit>/shots/files-03-title-rename-error.png`
- Source:
  - `src/renderer/src/components/NoteView.tsx:352-363`: Enter calls `commitTitle()` and then `blur()`, and `onBlur={commitTitle}` commits a second time against the old `relPath`, which is the error.
  - Escape calls `setTitle(name)` and then `blur()`. The blur handler still sees the typed title in its closure, so the rename goes through (`commitTitle` at 101-108).

### 9. New and moved items are never revealed or selected, and there is no "Reveal active file" or "Collapse all"
- Severity: medium
- Stone:
  - Mod+N with `Projects/Ideas/Draft.md` open creates `Projects/Ideas/Untitled.md`, but `Projects` stays collapsed, so the new note isn't visible in the tree.
  - "New note here" on a collapsed folder: the same thing.
  - Moving a note into a collapsed folder: the note disappears from view.
  - Opening a note with Mod+P doesn't expand or scroll the tree to it.
  - The sidebar has no toolbar (VS Code's New File / New Folder / Refresh / Collapse All). "New page" and the folder icon sit at the bottom of the sidebar, far from the tree's top.
  - Neither "Collapse all" nor "Reveal in sidebar" exists anywhere.
  - (New *folders* inside a collapsed parent do expand the parent. That works.)
- VS Code: new files and folders appear in an inline box at the target, expanded and selected. "Auto Reveal" keeps the active file selected and scrolled into view. The explorer title bar has Collapse Folders.
- Repro:
  ```
  stone-ctl call openNote '"Projects/Ideas/Draft.md"' ; stone-ctl press Mod+N
  stone-ctl snapshot | grep "Expand Projects"       # (collapsed)
  stone-ctl click "label=Collapse Work" ; stone-ctl press Mod+P ; stone-ctl type "Escaped" ; stone-ctl press Enter
  stone-ctl snapshot | grep "Expand Work"           # still collapsed
  ```
- Screenshot: `<audit>/shots/files-04-modn-not-revealed.png`
- Source:
  - `src/renderer/src/store.ts:1280-1297`: there is no expand/reveal step.
  - `src/renderer/src/components/Sidebar.tsx:886-888`: only `newFolder` un-collapses its parent.

### 10. Where a new note lands is surprising
- Severity: medium
- Stone: "New page", Mod+N and the tab "+" ignore anything in the tree, because the tree has no selection. Instead:
  - With nothing open, the note goes to a hidden setting folder (`inboxFolder`, default `Notes`), which Stone **creates at the vault root if it doesn't exist**. In this vault, `Notes/Untitled.md` appeared in a folder the user never made.
  - With a note open, the new note goes next to the active note, even when you were just browsing a different folder in the tree.
- VS Code: New File goes into the folder selected or focused in the explorer, or the root if nothing is selected, and you see the box appear there.
- Repro:
  ```
  # fresh vault, nothing open
  stone-ctl click "label=New page" ; stone-ctl tree    # Notes/ + Notes/Untitled.md created
  ```
- Screenshot: `<audit>/shots/files-02-newpage.png`
- Source: `src/renderer/src/store.ts:1285-1286` (`folder ?? (active !== null ? parentFolder(active) : (settings?.inboxFolder ?? 'Notes'))`).

### 11. Invalid or duplicate names are fixed silently, or rejected only after the dialog has closed
- Severity: medium
- Stone:
  - Renaming a note to a name that already exists **succeeds silently as "Site 2"**, with no message.
  - Characters are dropped silently:
    - note "Plan: v2/final" becomes `Plan v2final.md`
    - folder "x:y" becomes `xy`
    - folder "Ideas#1 [draft]" becomes `Ideas1 draft`
    - folder "???" becomes `Untitled`
  - "New folder" or "Rename folder" with a name that already exists closes the dialog and *then* shows an error toast (`A folder with that name already exists.` / `"Work" already exists there.`), so the typed name is lost.
  - The "Create folder" button doesn't validate as you type. It is only disabled while the box is empty.
- VS Code: the inline box shows a red message as you type ("A file or folder **Site** already exists at this location. Please choose a different name.", or "The name **x:y** is not valid…"). The box stays open until the name is valid, and nothing is silently rewritten.
- Repro:
  ```
  stone-ctl click e48 --right ; stone-ctl click "text=Rename" ; stone-ctl press Mod+A ; stone-ctl type 'Site
  '    # (e48 = Projects/Untitled) -> Projects/Site 2.md, no toast
  for n in 'Archive' 'x:y' '???' 'Ideas#1 [draft]'; do stone-ctl click "label=New folder"; stone-ctl type "$n
  "; done   # toasts: error / Created xy. / Created Untitled. / Created Ideas1 draft.
  ```
- Screenshot: `<audit>/shots/files-08-folder-names.png`
- Source:
  - `src/main/vault/fs.ts:640-648`: `sanitizeFilename` strips `\/:*?"<>|#^[]` and falls back to 'Untitled'.
  - `fs.ts:658-672`: `uniquePath` adds " 2".
  - `src/main/vault/store.ts:865`: rename uses `uniquePath`.

### 12. Rename and move don't update path-style wikilinks or markdown links
- Severity: medium
- Stone: Renaming `Work/Site.md` to `Homepage`:
  - Rewrote `[[Site]]`, `[[Site|alias]]` and `[[Site#See]]` correctly.
  - Left `[[Work/Site]]`, `[md link](Work/Site.md)` and `[rel](../Work/Site.md)` pointing at a file that no longer exists.
  - Moves rewrite no links at all, by design ("wikilinks resolve by name"), so any path-based link breaks on a move.
- VS Code: with `markdown.updateLinksOnFileMove.enabled`, renaming or moving a .md file (or folder) offers to update every markdown link that points at it.
- Repro:
  ```
  printf '# Ref\n\n- [[Site]]\n- [[Site|the site]]\n- [[Site#See]]\n- [[Work/Site]]\n- [md link](Work/Site.md)\n- [rel](../Work/Site.md)\n' > <vault>/Clients/Ref.md
  stone-ctl click <Work/Site row> --right ; stone-ctl click "text=Rename" ; stone-ctl press Mod+A ; stone-ctl type 'Homepage
  '
  cat <vault>/Clients/Ref.md    # last three links still say Site
  ```
- Source:
  - `src/main/vault/store.ts:871-885`: only `\[\[oldName(#|\|...)?\]\]` is rewritten.
  - `store.ts:1093-1097`: `movePath` doesn't touch links.

### 13. Rename, move and duplicate take you away from the note you were reading
- Severity: medium
- Stone:
  - Renaming a note from the tree menu opens the renamed note: with `Archive/Archive.md` open, renaming Website made `Projects/Site.md` active.
  - Moving a note opens it. Dragging Inbox onto Archive while reading `Notes/Untitled.md` switched to `Archive/Inbox.md`.
  - Duplicating a note opens the copy.
  - Tidying up the tree therefore keeps switching the editor between notes.
- VS Code: rename, move and copy in the explorer leave the active editor alone. Only the renamed file's own tab is updated.
- Repro:
  ```
  stone-ctl call openNote '"Notes/Untitled.md"'
  stone-ctl drag "css=[data-treerow][data-tip^='Inbox']" "css=[data-treerow]:has([aria-label='Expand Archive'])"
  stone-ctl state activeRelPath     # Archive/Inbox.md
  ```
- Source: `src/renderer/src/store.ts:1363` (`renameNote` calls `openNote(next)`), `:1372` (`moveNote`) and `:1383` (`duplicateNote`).

### 14. No multi-select, so no bulk move or delete
- Severity: medium
- Stone: Shift-click opens the clicked note (no range selection), and Cmd-click opens it in a new tab (the tab count went from 6 to 7). No row has `aria-selected`. Moving or deleting ten notes means ten right-click → submenu → click sequences.
- VS Code: Shift-click selects a range and Cmd-click toggles a row. You can then drag, delete or cut/paste the whole selection.
- Repro:
  ```
  stone-ctl click "css=[data-treerow][data-tip^='Draft']"
  stone-ctl click "css=[data-treerow][data-tip^='.dotnote']" --mods Shift
  stone-ctl state activeRelPath      # just .dotnote opened
  stone-ctl click "css=[data-treerow][data-tip^='Draft']" --mods Mod   # new tab, not a selection
  ```
- Source: `src/renderer/src/components/Sidebar.tsx:181` (`onClick` maps meta/ctrl to `newTab`; no selection state anywhere).

### 15. "Move to" is a flat list of every folder in the vault
- Severity: medium
- Stone: The note menu's "Move to ›" submenu:
  - Lists "Vault root" plus every folder path in the vault, with no search box and no tree. In this small vault it was already 15 entries, scrolling inside a 320px box.
  - Includes the folder the note is already in.
  - Sorts by plain string order, which puts every uppercase name before every lowercase one: `.hidden, Archive, Clients, …, Work/Q3, a, a/b, xy`. The tree uses case-insensitive order instead.
  - Has no "New folder…" entry.
  - Opens only on hover. Clicking "Move to" closes the whole menu.
- VS Code: you drag and drop (with hover-expand) in the tree, or use cut/paste. Extensions and the "Move file" quick pick provide a searchable folder picker.
- Repro:
  ```
  stone-ctl click "css=[data-treerow][data-tip^='Escaped name']" --right
  stone-ctl click "has=Move to" (closes the menu)  |  stone-ctl hover <Move to ref> ; stone-ctl snapshot
  ```
- Screenshot: `<audit>/shots/files-12-move-to-menu.png`
- Source:
  - `src/renderer/src/components/Sidebar.tsx:837-845` (`folderList.map(...)`, unfiltered).
  - `src/renderer/src/components/ContextMenu.tsx:156-170`: the submenu opens on `onMouseEnter` only.

### 16. A note that shares its folder's name disappears from the tree
- Severity: medium
- Stone: A note whose filename matches its folder (`Archive/Archive.md`) is treated as the folder's "folder note" and left out of the tree. A user who creates a `Recipes/Recipes.md` overview, or renames a note inside `Q3` to "Q3", sees it vanish from the list. It can only be reached by clicking the folder name. The folder count excludes it.
- VS Code: shows every file.
- Repro:
  ```
  stone-ctl click "text=Archive" ; stone-ctl tree | grep Archive/Archive.md
  stone-ctl click "label=Expand Archive" ; stone-ctl snapshot   # Old, Inbox only; Archive.md not listed
  ```
- Source: `src/renderer/src/components/Sidebar.tsx:99-102` (`if (folderDefinedBy(note.relPath)) continue`).

### 17. The right-clicked row isn't highlighted
- Severity: low
- Stone: With "Website" active, right-clicking "Escaped name" opens the menu next to it, but the highlight stays on "Website". Nothing marks which row the menu (and "Move to trash") will act on.
- VS Code: the right-clicked item gets a focus outline for as long as the menu is open.
- Repro: `stone-ctl call openNote '"Projects/Site.md"' ; stone-ctl click "css=[data-treerow][data-tip^='Escaped name']" --right ; stone-ctl shot ...`
- Screenshot: `<audit>/shots/files-12-move-to-menu.png` (first capture, before the submenu opened, showed the same)

### 18. Sort order isn't numeric-aware
- Severity: low
- Stone: `Note 1, Note 10, Note 2, Note 9`.
- VS Code: `Note 1, Note 2, Note 9, Note 10` (the default `explorer.sortOrder` compares numbers within names).
- Repro:
  ```
  for n in "Note 1" "Note 2" "Note 10" "Note 9"; do printf 'body\n' > "<vault>/Sort/$n.md"; done
  stone-ctl eval "[...document.querySelectorAll('[data-treerow]')].map(e=>e.dataset.tip||e.textContent).filter(t=>t.startsWith('Note ')).join(' | ')"
  ```
- Source: `src/renderer/src/components/Sidebar.tsx:132-133` (`localeCompare` with no `{numeric: true}`).

### 19. Nesting is hard to read: no indent guides, and an empty expanded folder looks like it contains the rows after it
- Severity: low
- Stone: Rows are indented 14px per level with no guide lines. An expanded empty folder (`Q3`, count 0) is followed directly by its parent's notes (`.dotnote`, `Website`) at the same indent. They read as if they were inside `Q3`.
- VS Code: indent guides, plus files at the same level as the folder are clearly aligned with it rather than nested under it.
- Screenshot: `<audit>/shots/files-11-renamed-label-stale.png` (Q3 then .dotnote / Website)
- Source: `src/renderer/src/components/Sidebar.tsx:179, 246` (`paddingLeft: 6 + depth * 14`).

### 20. The breadcrumb often drops the folder path
- Severity: low
- Stone: The breadcrumb above a note is the other place to see where a note lives, and it often shows only the file:
  - After renaming via the title field ("Meeting notes"), and after Mod+N into `Projects/Ideas/`, it showed just the file name with a folder icon.
  - Same after moving Inbox into Archive, and on `Projects/Site.md`.
  - Other times it showed the full trail (`Notes / Untitled`, `Projects / Site`).
  - So right after creating or moving a note, you can't reliably tell where it went.
- VS Code: the breadcrumb always shows the full path.
- Repro: `stone-ctl call openNote '"Projects/Ideas/Draft.md"' ; stone-ctl press Mod+N ; stone-ctl shot ...` (crumb shows "Untitled" only)
- Screenshot: `<audit>/shots/files-04-modn-not-revealed.png`
- Source: probably the `narrow` ResizeObserver in `src/renderer/src/components/NoteView.tsx:86-89` (the trail is hidden when the header measures under 560px). Not confirmed.

### 21. Folder rows announce only their child count to screen readers
- Severity: low
- Stone: The accessible name of each folder `treeitem` is its count (`treeitem "1"`, `treeitem "0"`, `treeitem "2"`) instead of its name.
- VS Code: each tree item is announced by its name.
- Repro: `stone-ctl snapshot | grep treeitem`
- Source: `src/renderer/src/components/Sidebar.tsx:244-312` (the row `div` has role treeitem and no `aria-label`; the count span is the only text outside the buttons).

---

## What already works as well as VS Code
- **Rename rewrites plain wikilinks.** `[[Website]]` in other notes became `[[Site]]`, including the `[[X|alias]]` and `[[X#heading]]` forms.
- **New folder inside a folder.** "New folder inside" on a folder's menu creates the subfolder and expands the collapsed parent so you can see it. A name with a slash (`a/b`) creates nested folders, as in VS Code.
- **Arrow-key tree navigation.** Up/Down, Home/End, Right expands then steps in, Left collapses then climbs to the parent, with roving tabindex.
- **Drag a note onto a folder row.** It works, highlights the target folder (`data-drop`), and reports "Moved to X."
- **Name collisions on move.** A move onto an existing filename is refused with a clear toast instead of overwriting.
- **Delete goes to a trash, not straight to permanent deletion.** Single notes can be restored from the Trash view ("Restored to Projects/.dotnote.md"). Folders can't (see finding 5).
- **Leading-dot names are allowed and still shown** (`.hidden/`, `.dotnote.md`).
- **Folders come before files**, and empty folders show in the tree.
- **The "Move to" menu is reachable** for notes, and its submenu scrolls instead of running off the screen.

---

## stone-ctl problems (bugs in the tool, not Stone)
1. **`type` doesn't turn `\n` into Enter, although `help` says "\n presses Enter".** `stone-ctl type "Clients\n"` typed the literal characters `Clients\n` into the New folder box (`value: "Clients\\n"`). Only a real newline character presses Enter (`src/main/control/keys.ts:222` checks `char === '\n'`).
2. **`doc` crashes when no note is open.** It prints `Cannot destructure property 'events' of 'result' as it is null.` instead of reporting that nothing is open.
3. **Clicking a row scrolled out of view in the sidebar silently does nothing.** `click e62 --right` on a tree row below the visible part of the scrolled sidebar list printed `ok`, but no menu opened, three times. After `stone-ctl scroll "css=.sidebar__list" 400` the same command worked. Either scroll the target into view first or report that it is off screen.
4. **`menu` labels must include the `&` mnemonic.** `stone-ctl menu "Edit > Undo"` fails with `No menu item "Edit > Undo"`, while `"&Edit > Undo"` works. The listing prints `&File`, `&Edit`, etc. Matching should ignore the `&`.
5. **Refs are renumbered by every snapshot, including the one an action takes internally.** After a `hover`, the ref `e74` that had pointed to "Move to ›" pointed to "Vault root". A script that reuses a ref across actions can click the wrong item (in a delete menu, potentially a destructive one). Worth a warning in `help`, or keep refs stable for elements that still exist.
6. **`logs` prints only `error: Error`** for a renderer error, with no message or stack, so it's useless for diagnosis.
7. **Relaunching without `--fresh` failed.** After `stone-ctl quit`, `launch --no-build --vault <dir>` (also with `--restart`) failed eight times over about 3 minutes, with `Stone exited while starting. Its log:` and an empty log, for both a new and the original vault. `launch --no-build --fresh --vault <dir>` worked at once. So something in the kept `user-data` stops startup. That may be a Stone bug in restoring the previous session, whose tabs pointed at moved or deleted files (finding 4), but the tool's empty log makes it impossible to tell. `launch` should show the exit code or stderr.
   - **Likely cause, found afterwards:** one of those "failed" launches left a live Electron main process. PID 47897, started 17:18:40, ran with this session's `STONE_CTL_DIR` and parent PID 1. `stone-ctl status` said "Stone is not running", and the process still had helpers attached. A stray main process like that would hold Electron's single-instance lock on the same user-data, which would explain why every launch after it without `--fresh` died at once. So `launch` can report failure while leaving the app running and unmanaged.
   - `stone-ctl quit` likewise printed `{"quit": true}` while its process (51329) was still alive a few seconds later.
   - I had to clear both with `kill`/`kill -9`. `launch` should kill what it started when it gives up, and `quit` should wait for the process to exit.
8. Once, early on: `click "text=New page"` printed `ok` but created nothing. The same click by ref (`click e24`) a moment later worked. Not reproduced, so possibly timing right after launch.

## Added after relaunch (belongs between findings 16 and 17 by importance)

### 22. A vault with folders but no notes shows no folders at all
- Severity: medium
- Stone: When a vault holds folders but no `.md` files (`Clients/Acme/`, `Research/`), the sidebar shows "No pages yet." and a "New page" button, and hides every folder. The main pane says "This folder is empty". The same thing would happen to any vault whose last note gets deleted. So a folder structure made in Finder, or brought in as an empty skeleton, can't be seen or used from Stone: you can't create a note inside one of those folders from the tree.
- VS Code: the explorer always shows every folder, including empty ones.
- Repro:
  ```
  mkdir -p <scratch>/files-vault2/Clients/Acme <scratch>/files-vault2/Research
  stone-ctl launch --no-build --fresh --vault <scratch>/files-vault2
  stone-ctl snapshot     # tree "Notes" contains only: text "No pages yet.", button "New page"
  ```
- Screenshot: `<audit>/shots/files-18-folders-only-vault.png`
- Source:
  - `src/renderer/src/components/Sidebar.tsx:1102-1118`: when `filtered.length === 0`, only the empty state is shown.
  - `Sidebar.tsx:1133`: `filtered.length > 0 && <FolderRows …>`. The folder rows depend on there being at least one note, even though `buildTree` already includes empty folders.
