import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { matchSettings, sectionInView } from '../lib/settings-search'
import { composing } from '../lib/composing'

/**
 * The column beside Settings: a search over every setting, and the list of
 * sections. It reads the sections from the page itself (each is a <section>
 * whose first .eyebrow names it), so a new section needs no entry here.
 */

const sectionsOf = (pane: HTMLElement): HTMLElement[] => [...pane.querySelectorAll<HTMLElement>(':scope > section')]
const titleOf = (section: HTMLElement): string => section.querySelector('.eyebrow')?.textContent?.trim() ?? ''
const rowsOf = (section: HTMLElement): HTMLElement[] => [...section.querySelectorAll<HTMLElement>('.row')]
// A row's data-also gives the words VS Code and others use for it, so "font" finds the text size (decision 186).
const searchTextOf = (row: HTMLElement): string => `${row.textContent ?? ''} ${row.dataset.also ?? ''}`

/** Hide what the search does not match; returns which sections are left. */
function applySearch(pane: HTMLElement, query: string): boolean[] {
  const sections = sectionsOf(pane)
  const matches = matchSettings(
    sections.map((section) => ({ title: titleOf(section), rows: rowsOf(section).map(searchTextOf) })),
    query
  )
  sections.forEach((section, i) => {
    section.hidden = !matches[i].show
    rowsOf(section).forEach((row, j) => (row.hidden = !matches[i].rows[j]))
    // A group heading inside a section (the keyboard's Navigation, Editor…) goes with its last row.
    for (const group of section.querySelectorAll<HTMLElement>('[data-settings-group]')) {
      group.hidden = rowsOf(group).every((row) => row.hidden)
    }
  })
  pane.toggleAttribute('data-searching', query.trim() !== '')
  return matches.map((match) => match.show)
}

export function SettingsNav({
  pane,
  query,
  onQuery
}: {
  pane: RefObject<HTMLDivElement | null>
  query: string
  onQuery: (query: string) => void
}) {
  const [titles, setTitles] = useState<string[]>([])
  const [current, setCurrent] = useState(0)
  const [shown, setShown] = useState<boolean[]>([])
  // After a click in the list the section clicked stays marked until the person scrolls themselves;
  // a section near the end can never scroll to the top, so the scroll position alone would mark another.
  const pinned = useRef(false)

  // Not a layout effect: this column comes before the pane, so the pane's ref is not attached yet when this column's layout effects run.
  useEffect(() => {
    if (pane.current) setTitles(sectionsOf(pane.current).map(titleOf))
  }, [pane])

  useLayoutEffect(() => {
    if (pane.current) setShown(applySearch(pane.current, query))
  }, [pane, query])

  useEffect(() => {
    const root = pane.current
    if (!root) return
    const onScroll = (): void => {
      if (pinned.current) return
      const shown = sectionsOf(root).map((section, i) => ({ section, i })).filter(({ section }) => !section.hidden)
      const at = sectionInView(shown.map(({ section }) => section.offsetTop), root.scrollTop)
      if (at >= 0) setCurrent(shown[at].i)
    }
    const unpin = (): void => {
      pinned.current = false
    }
    root.addEventListener('scroll', onScroll)
    root.addEventListener('wheel', unpin)
    root.addEventListener('keydown', unpin)
    return () => {
      root.removeEventListener('scroll', onScroll)
      root.removeEventListener('wheel', unpin)
      root.removeEventListener('keydown', unpin)
    }
  }, [pane])

  const goTo = (index: number): void => {
    const root = pane.current
    const section = root && sectionsOf(root)[index]
    if (!root || !section) return
    pinned.current = true
    setCurrent(index)
    root.scrollTo({ top: section.offsetTop - parseFloat(getComputedStyle(root).paddingTop) })
  }

  return (
    <nav className="settings__nav" aria-label="Settings sections">
      <input
        className="field settings__search"
        type="search"
        placeholder="Search settings"
        aria-label="Search settings"
        data-autofocus
        value={query}
        onChange={(e) => onQuery(e.target.value)}
        onKeyDown={(e) => {
          // Escape clears a search first, and closes Settings only from an empty one.
          if (e.key === 'Escape' && query !== '' && !composing(e.nativeEvent)) {
            e.preventDefault()
            onQuery('')
          }
        }}
      />
      {titles.map((title, index) => (
        <button
          key={title}
          type="button"
          className="settings__navitem"
          aria-current={index === current}
          hidden={shown[index] === false}
          onClick={() => goTo(index)}
        >
          {title}
        </button>
      ))}
      {shown.length > 0 && shown.every((show) => !show) && (
        <p className="settings__empty" role="status">
          No settings match “{query.trim()}”
        </p>
      )}
    </nav>
  )
}
