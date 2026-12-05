import { use, useEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react'

import { TextInput } from './Field.tsx'
import styles from './HeaderMenu.module.css'
import { boxKeyOf, MenuSearchSlot } from './menuSearch.ts'

/**
 * **A search box inside a «…» menu** (UX-13 item 1, the plan's §2.1; D-1152) — at the top of what it filters, always
 * there, and the menu's focus when it opens — taken as it mounts, before Radix's focus scope looks (finding the focus
 * inside already, the scope leaves it; no scroll, for the menu is not placed yet). A letter typed on any row of the menu
 * lands here (`HeaderMenu`'s `onKeyDown`, composed before Radix's typeahead); in the box a letter
 * goes no further, ↓ goes to the first row shown below it, and a plain Enter is `onEnter` — the caller's, which writes
 * nothing for an empty query. Esc, Tab and Ctrl+Enter pass on (`boxKeyOf`).
 */
export function HeaderMenuSearch({ label, query, onQuery, onEnter }: {
  label: string
  query: string
  onQuery: (next: string) => void
  onEnter: () => void
}) {
  const slot = use(MenuSearchSlot)
  const input = useRef<HTMLInputElement | null>(null)
  useEffect(() => { input.current?.focus({ preventScroll: true }) }, [])
  // Said to the menu after every render, so a letter from a row appends to the query as it now stands.
  useEffect(() => {
    if (slot === null) return undefined
    slot.current = {
      take: (character) => {
        input.current?.focus()
        onQuery(`${input.current?.value ?? ''}${character}`)
      },
    }
    return () => { slot.current = null }
  })
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    const does = boxKeyOf(event)
    if (does === 'type') {
      event.stopPropagation()
      return
    }
    if (does === 'pass') return
    event.preventDefault()
    if (does === 'down') firstRowAfter(event.currentTarget)?.focus()
    if (does === 'enter') onEnter()
  }
  return (
    <div className={styles.search}>
      <TextInput
        ref={input} type="search" value={query} placeholder={label} aria-label={label} autoComplete="off" data-menu-search
        onChange={(event) => { onQuery(event.target.value) }} onKeyDown={onKeyDown}
      />
    </div>
  )
}

/**
 * **A row the pointer leaves never takes the focus from the box** (BATCH 6's gate, D-1160) — every row of a `HeaderMenu`
 * is given it. Radix hands the focus to the menu itself when the pointer leaves a row (its roving focus then passes it to a
 * row); a search that narrows the list slides rows from under a pointer at rest, so the box lost his typing between two
 * letters and his Enter pressed whatever row the focus had landed on («Manage tags…» among them). Prevented here, Radix's
 * own handler does not run. The pointer moving ONTO a row still focuses that row; a menu with no box, or with the focus
 * on a row, is as Radix makes it.
 */
export function keepTheBoxFocused(event: PointerEvent<HTMLElement>): void {
  const box = event.currentTarget.closest('[role="menu"]')?.querySelector('[data-menu-search]')
  if (box instanceof HTMLElement && box === document.activeElement) event.preventDefault()
}

/** The first row of the menu below the box that can be pressed — what ↓ goes to. */
function firstRowAfter(box: HTMLElement): HTMLElement | undefined {
  const rows = box.closest('[role="menu"]')?.querySelectorAll<HTMLElement>('[role^="menuitem"]:not([data-disabled])') ?? []
  return [...rows].find((row) => (box.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0)
}
