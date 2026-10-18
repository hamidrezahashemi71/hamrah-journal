import { createContext } from 'react'

/**
 * **Whether the card form on screen still holds only what it opened with** — the dialog's answer to "does `Esc` or × ask
 * first?" (D-574, which replaced D-538's "may `Esc` close this?").
 *
 * The dialog owns `Esc`; the form's content is two components down, in the kind's `Form` and the frame. The one place
 * that already compares the two is the draft (`useCardDraft`: content against baseline, the test that decides whether
 * a draft is worth keeping), so it reports the answer here and the dialog reads it at the keypress. A mutable box
 * rather than state: nothing renders from it.
 */
export const FormUntouchedContext = createContext<{ current: boolean } | null>(null)
