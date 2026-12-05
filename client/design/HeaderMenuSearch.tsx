import { use, useEffect, useRef, type KeyboardEvent } from 'react'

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

/** The first row of the menu below the box that can be pressed — what ↓ goes to. */
function firstRowAfter(box: HTMLElement): HTMLElement | undefined {
  const rows = box.closest('[role="menu"]')?.querySelectorAll<HTMLElement>('[role^="menuitem"]:not([data-disabled])') ?? []
  return [...rows].find((row) => (box.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0)
}
