import { createContext, type RefObject } from 'react'

/**
 * **What a key does in a «…» menu that holds a search box** (UX-13 item 1, the plan's §2.1; D-1152) — pure, so each
 * rule is one test. Radix's own typeahead moves the focus to a row whose name starts with the letter; with a box in the
 * menu, a letter is the box's, wherever the focus is.
 */

/** The menu's search box as its menu reaches it — to type into it a character pressed on a row. */
export interface MenuSearchBox {
  readonly take: (character: string) => void
}

/** Where a `HeaderMenuSearch` says it is: its `HeaderMenu`'s slot — null outside a menu, empty in a menu without a box. */
export const MenuSearchSlot = createContext<RefObject<MenuSearchBox | null> | null>(null)

export interface MenuKey {
  readonly key: string
  readonly ctrlKey: boolean
  readonly altKey: boolean
  readonly metaKey: boolean
  readonly repeat: boolean
}

const chord = (event: MenuKey): boolean => event.ctrlKey || event.altKey || event.metaKey
/** One character, with no Ctrl, Alt or Meta — Shift is a capital or a Farsi letter's other form, still typing. */
const typed = (event: MenuKey): boolean => !chord(event) && [...event.key].length === 1

/**
 * A key pressed on a ROW of the menu: a plain character goes into the box (so a pointer resting on the list never steals
 * his typing); Space stays the row's own press, as every other key.
 */
export function rowKeyOf(event: MenuKey): 'to-box' | 'row' {
  return typed(event) && event.key !== ' ' ? 'to-box' : 'row'
}

/**
 * A key pressed IN the box: a character (Space included) types — and goes no further, so no typeahead sees it; ↓ goes to
 * the first row shown; a plain Enter is the box's `onEnter` — never an auto-repeated one (the «…» trigger's Enter held
 * into the box, data-integrity-reviewer's MAJOR 1 on the plan), which is swallowed; Esc, Tab and any chord with Ctrl, Alt
 * or Meta pass on (Ctrl+Enter saves the lesson form, S3).
 */
export function boxKeyOf(event: MenuKey): 'type' | 'down' | 'enter' | 'swallow' | 'pass' {
  if (typed(event)) return 'type'
  if (chord(event)) return 'pass'
  if (event.key === 'ArrowDown') return 'down'
  if (event.key === 'Enter') return event.repeat ? 'swallow' : 'enter'
  return 'pass'
}
