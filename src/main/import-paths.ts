import { sanitizeFilename } from '@shared/file-names'

// Notion appends a 32-character hash to every file and folder name of an export.
const NOTION_HASH_RE = /\s+[0-9a-f]{32}(?=$|\.)/i

/** A name from an export without the hash Notion appends to it. */
export function stripNotionHash(name: string): string {
  return name.replace(NOTION_HASH_RE, '')
}

/**
 * The folders, within an import's destination, for a note found in `exportDir`, its folder within the export with
 * `/` between folders: the export's own, each without Notion's hash and what no name may hold. Every note had gone
 * into the destination itself, so `Projects/Website.md` and `Archive/Website.md` came in as `Website` and
 * `Website 2` (decision 342).
 */
export function importedFolders(exportDir: string): string[] {
  return exportDir
    .split('/')
    .filter((part) => part !== '' && part !== '.')
    .map((part) => sanitizeFilename(stripNotionHash(part)))
}
