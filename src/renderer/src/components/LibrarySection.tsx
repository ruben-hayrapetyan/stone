import { useEffect, useState } from 'react'
import type { LibraryDoc } from '@shared/types'
import { docTarget, useStone, type OpenOpts } from '../store'
import { IconChevronRight, IconCloud } from '../ui/icons'
import { treeIndent } from '../lib/tree-indent'

/**
 * The library: documents from folders outside the vault, listed below the
 * notes once a folder is added (PROGRESS.md decision 118). It was the
 * sidebar's Docs tab, named like the help panel and empty for most people.
 *
 * Grouped by the folder they came from, because that is the distinction a
 * person actually holds — "my notebooks" against "papers I downloaded" — and it
 * is the only structure the watched folders give us for free.
 */

const COLLAPSED_DOCS_KEY = 'stone.collapsedDocFolders'

/** A folder within one watched library folder, keyed by `${libraryFolderId}/sub/path`. */
interface DocFolderNode {
  name: string
  path: string
  folders: DocFolderNode[]
  docs: LibraryDoc[]
}

/** Rebuild a watched folder's on-disk subfolders from each document's `folderPath`. */
function buildDocTree(docs: LibraryDoc[], keyPrefix: string): DocFolderNode {
  const root: DocFolderNode = { name: '', path: keyPrefix, folders: [], docs: [] }

  const folderAt = (segments: string[]): DocFolderNode => {
    let cursor = root
    let walked = keyPrefix
    for (const part of segments) {
      walked = `${walked}/${part}`
      let next = cursor.folders.find((f) => f.name === part)
      if (!next) {
        next = { name: part, path: walked, folders: [], docs: [] }
        cursor.folders.push(next)
      }
      cursor = next
    }
    return cursor
  }

  for (const doc of docs) {
    const target = doc.folderPath ? folderAt(doc.folderPath.split('/')) : root
    target.docs.push(doc)
  }

  const sort = (folder: DocFolderNode): void => {
    folder.folders.sort((a, b) => a.name.localeCompare(b.name))
    folder.docs.sort((a, b) => a.name.localeCompare(b.name))
    folder.folders.forEach(sort)
  }
  sort(root)
  return root
}

function DocRow({
  doc,
  depth,
  active,
  onOpen
}: {
  doc: LibraryDoc
  depth: number
  active: boolean
  onOpen: (path: string, opts: OpenOpts) => void
}) {
  return (
    <button
      type="button"
      className="treerow"
      data-treerow
      role="treeitem"
      tabIndex={-1}
      aria-current={active}
      style={treeIndent(depth)}
      data-tip={`${doc.name} · ${doc.path}`}
      onClick={(e) => onOpen(doc.path, { newTab: e.metaKey || e.ctrlKey })}
      onDoubleClick={() => onOpen(doc.path, { keep: true })}
      onAuxClick={(e) => {
        if (e.button === 1) onOpen(doc.path, { newTab: true })
      }}
    >
      <span className="treerow__twist" />
      <span className="treerow__icon">
        <span className="treerow__emoji">◫</span>
      </span>
      <span className="treerow__label truncate">{doc.name}</span>
      {doc.evicted ? (
        <span className="treerow__count" data-tip="Not downloaded from iCloud">
          <IconCloud size={11} />
        </span>
      ) : (
        doc.pageCount !== null && (
          <span className="treerow__count" data-tip={`${doc.pageCount} pages`}>
            {doc.pageCount}
          </span>
        )
      )}
    </button>
  )
}

function DocFolderRows({
  folder,
  depth,
  collapsed,
  toggle,
  activeRelPath,
  onOpen
}: {
  folder: DocFolderNode
  depth: number
  collapsed: Set<string>
  toggle: (path: string) => void
  activeRelPath: string | null
  onOpen: (path: string, opts: OpenOpts) => void
}) {
  return (
    <>
      {folder.folders.map((child) => {
        const isCollapsed = collapsed.has(child.path)
        const count = child.docs.length + child.folders.length
        return (
          <div key={child.path}>
            <button
              type="button"
              className="treerow treerow--folder"
              style={treeIndent(depth)}
              aria-expanded={!isCollapsed}
              onClick={() => toggle(child.path)}
            >
              <span className={`treerow__twist ${isCollapsed ? '' : 'treerow__twist--open'}`}>
                <IconChevronRight size={12} />
              </span>
              <span className="treerow__label truncate">{child.name}</span>
              <span className="treerow__count">{count}</span>
            </button>
            {!isCollapsed && (
              <DocFolderRows
                folder={child}
                depth={depth + 1}
                collapsed={collapsed}
                toggle={toggle}
                activeRelPath={activeRelPath}
                onOpen={onOpen}
              />
            )}
          </div>
        )
      })}
      {folder.docs.map((doc) => (
        <DocRow
          key={doc.id}
          doc={doc}
          depth={depth}
          active={activeRelPath === docTarget(doc.path)}
          onOpen={onOpen}
        />
      ))}
    </>
  )
}

export function LibrarySection({ filter }: { filter: string }) {
  const documents = useStone((s) => s.documents)
  const folders = useStone((s) => s.settings?.libraryFolders ?? [])
  const openDocument = useStone((s) => s.openDocument)
  const activeRelPath = useStone((s) => s.activeRelPath)
  
  const [collapsed, setCollapsed] = useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(COLLAPSED_DOCS_KEY) ?? '[]') as string[])
    } catch {
      return new Set()
    }
  })
  useEffect(() => {
    localStorage.setItem(COLLAPSED_DOCS_KEY, JSON.stringify([...collapsed]))
  }, [collapsed])
  const toggle = (path: string): void => {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      return next
    })
  }

  const onOpen = (path: string, opts: OpenOpts): void => {
    openDocument(path, opts)
  }

  const q = filter.trim().toLowerCase()
  const shown = q ? documents.filter((d) => d.name.toLowerCase().includes(q)) : documents

  // Until a folder of documents is added there is no library to show; adding one is in the palette and Settings.
  if (folders.length === 0) return null
  return (
    <div className="sidebar__library" data-section="library">
      <div className="sidebar__group eyebrow">Library</div>
      {shown.length === 0 && (
        <p className="empty__body" style={{ padding: '8px 6px', textAlign: 'left' }}>
          {q ? 'No documents match that search.' : 'No documents found in your folders yet.'}
        </p>
      )}

      {folders.map((folder) => {
        const mine = shown.filter((d) => d.folderId === folder.id)
        if (mine.length === 0) return null
        const tree = buildDocTree(mine, folder.id)
        return (
          <div key={folder.id}>
            <div className="sidebar__group eyebrow">{folder.label}</div>
            <DocFolderRows
              folder={tree}
              depth={0}
              collapsed={collapsed}
              toggle={toggle}
              activeRelPath={activeRelPath}
              onOpen={onOpen}
            />
          </div>
        )
      })}
    </div>
  )
}
