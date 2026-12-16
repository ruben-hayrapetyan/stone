/**
 * What a block run on its own prints, with the scratch folder it was written to taken out of the paths in it, leaving
 * each file's own name. A traceback named `/var/folders/…/stone-run-gtjsYd/main.py`, a file removed when the run ends
 * (decision 687). The folders are taken longest first, as macOS reports `/var/…` also as `/private/var/…`, which holds
 * it.
 */
export function withoutScratchFolder(text: string, folders: string[], sep: string): string {
  return [...folders]
    .sort((a, b) => b.length - a.length)
    .reduce((out, folder) => out.split(folder + sep).join(''), text)
}
