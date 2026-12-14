/** How many notes, and how many other files (boards, pictures, PDFs), a folder holds at any depth. */
export interface FolderContents {
  notes: number
  files: number
}

const counted = (n: number, thing: string): string => `${n} ${thing}${n === 1 ? '' : 's'}`

/**
 * What a folder holds, in words: "2 notes", "1 file", "2 notes and 1 other file". Only notes were counted, so a folder
 * of boards, pictures or PDFs was "0 notes" when trashed and in the trash, where it might be emptied for good (third
 * audit, canvas-views 11).
 */
export function contentsText({ notes, files }: FolderContents): string {
  if (files === 0) return counted(notes, 'note')
  if (notes === 0) return counted(files, 'file')
  return `${counted(notes, 'note')} and ${counted(files, 'other file')}`
}
