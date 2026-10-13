import { createContext } from 'react'

/**
 * **Whether the card form on screen still holds only what it opened with** — the dialog's answer to "may `Esc` close
 * this?" (owner's ruling, 2026-10-13, D-538).
 *
 * The dialog owns `Esc`; the form's content is two components down, in the kind's `Form` and the frame. The one place
 * that already compares the two is the draft (`useCardDraft`: content against baseline, the test that decides whether
 * a draft is worth keeping), so it reports the answer here and the dialog reads it at the keypress. A mutable box
 * rather than state: nothing renders from it.
 */
export const FormUntouchedContext = createContext<{ current: boolean } | null>(null)
