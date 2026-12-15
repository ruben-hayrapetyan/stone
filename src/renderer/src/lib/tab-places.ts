/**
 * Where each tab left each file it showed, while Stone runs: a PDF's page and zoom (decision 625), a note's scroll
 * (decision 626). A tab shown again, or a file Back returns to in it, comes back there, as decision 611 asks; a new
 * tab has no place yet. Kept by tab and file together, as a preview tab shows one file after another under one id.
 */

export function tabPlaceKey(tabId: string, target: string): string {
  return `${tabId}\n${target}`
}

// More than the tabs a session keeps open; the place left longest ago goes first.
const KEPT = 64

export function createTabPlaces<Place>() {
  const places = new Map<string, Place>()
  return {
    get: (key: string): Place | null => places.get(key) ?? null,
    keep(key: string, place: Place): void {
      places.delete(key)
      places.set(key, place)
      if (places.size > KEPT) places.delete(places.keys().next().value as string)
    }
  }
}
