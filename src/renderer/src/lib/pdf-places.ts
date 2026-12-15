/**
 * Where each PDF tab was left, its page and zoom, while Stone runs (decision 625). A tab shown again, or a PDF Back
 * returns to in it, comes back there, as a note's tab does (decision 611); a new tab has no place yet and starts at
 * the first page. Kept by tab and file together, as a preview tab shows one file after another under one id.
 */
export interface PdfPlace {
  page: number
  zoom: number
}

// More than the PDF tabs a session keeps open; the place left longest ago goes first.
const KEPT = 64
const places = new Map<string, PdfPlace>()

export function pdfPlaceKey(tabId: string, target: string): string {
  return `${tabId}\n${target}`
}

export function pdfPlace(key: string): PdfPlace | null {
  return places.get(key) ?? null
}

export function keepPdfPlace(key: string, place: PdfPlace): void {
  places.delete(key)
  places.set(key, place)
  if (places.size > KEPT) places.delete(places.keys().next().value as string)
}
