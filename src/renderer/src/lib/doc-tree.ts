import type { LibraryDoc } from '@shared/types'
import { compareNames } from '@shared/name-order'

/** A folder within one watched library folder, keyed by `${libraryFolderId}/sub/path`. */
export interface DocFolderNode {
  name: string
  path: string
  folders: DocFolderNode[]
  docs: LibraryDoc[]
}

/** Rebuild a watched folder's on-disk subfolders from each document's `folderPath`. */
export function buildDocTree(docs: LibraryDoc[], keyPrefix: string): DocFolderNode {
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

  // As the tree orders names; letter by letter, a course's lectures read 1, 10, 11, then 2 (decision 331).
  const sort = (folder: DocFolderNode): void => {
    folder.folders.sort((a, b) => compareNames(a.name, b.name))
    folder.docs.sort((a, b) => compareNames(a.name, b.name))
    folder.folders.forEach(sort)
  }
  sort(root)
  return root
}
