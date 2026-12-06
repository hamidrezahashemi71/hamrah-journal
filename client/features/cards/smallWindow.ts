import { createContext, useContext, useEffect, useState } from 'react'

/**
 * **A small window** (UX-13 item 11-1, his words: "on smaller displays the text area is the main, central box"; D-1172):
 * under 900 px wide OR under 800 px high. The one place these numbers live — the stylesheets key off the attribute the
 * day-and-time line sets (`data-small-order`), never a media query of their own.
 */
export const SMALL_WINDOW = { width: 900, height: 800 } as const
export const SMALL_WINDOW_QUERY = `(width < ${String(SMALL_WINDOW.width)}px), (height < ${String(SMALL_WINDOW.height)}px)`

/**
 * **What a kind's form gives way to in a small window** — `text-first`: its text is the main box (his Q2 = B: the #note
 * and the #analysis); the day and time fold to one line, the pictures to one row of 64-px thumbnails. `as-written`: every
 * field as it stands, whatever the window (a #plan's prices stay at the top, a #trade's form keeps its order). Said by the
 * kind's own form around its frame — no registry field, no kind compared anywhere. A variant, not a flag (rule 12).
 */
export type SmallWindowOrder = 'text-first' | 'as-written'

export const SmallWindowOrderContext = createContext<SmallWindowOrder>('as-written')

/** Whether the window is small now — `usePhoneWidth`'s `matchMedia` pattern; never small where there is no window. */
export function useSmallWindow(): boolean {
  const [small, setSmall] = useState(() => typeof window !== 'undefined' && window.matchMedia(SMALL_WINDOW_QUERY).matches)

  useEffect(() => {
    const query = window.matchMedia(SMALL_WINDOW_QUERY)
    const follow = (event: MediaQueryListEvent): void => { setSmall(event.matches) }
    query.addEventListener('change', follow)
    return () => { query.removeEventListener('change', follow) }
  }, [])

  return small
}

/** Whether this form's text comes first now: its kind said so, and the window is small. */
export function useTextFirst(): boolean {
  const order = useContext(SmallWindowOrderContext)
  const small = useSmallWindow()
  return order === 'text-first' && small
}

/** What opened a folded day and time: his press, or a refused time — or nothing yet. */
export type WhenOpening = 'press' | 'refusal' | null

/**
 * **A refused time opens the line by itself** (D-1172): the refusal is about a box the line hides, so the box comes back
 * — and, once opened by anything, the boxes stay open for the rest of the form's life: a box he is correcting never folds
 * away under him.
 */
export function openingOf(opened: WhenOpening, timeError: string | null): WhenOpening {
  if (opened !== null) return opened
  return timeError === null ? null : 'refusal'
}

/** How the day and time show: one folded line only where the form's text comes first and nothing has opened them. */
export function whenShown(textFirst: boolean, opening: WhenOpening): 'folded' | 'open' {
  return textFirst && opening === null ? 'folded' : 'open'
}

/**
 * **The folded line carries what it folds** (data-integrity-reviewer's MAJOR 2 on the plan): Day and Time as labelled
 * values — and «Happened on» beside Day whenever the card has an instant (the frame's rule, D-024, D-045), so the line
 * never hides a date the boxes would show.
 */
export function whenPairs(
  words: { day: string; happenedOn: string; time: string },
  day: string,
  instantDate: string | null,
  time: string,
): readonly (readonly [name: string, value: string])[] {
  return [
    [words.day, day],
    ...(instantDate === null ? [] : [[words.happenedOn, instantDate] as const]),
    [words.time, time],
  ]
}
