import { createContext, useContext } from 'react'

/**
 * **The instant a NEW card's form opens with, when something already knows it** — today, the deal a
 * `#trade` is being filled from (21C).
 *
 * A context rather than a prop, for `kindLabel.ts`' reason: `CardFormFrame` is rendered by all five
 * kinds' `Form`s, none of which has any use for this, so a prop would be five pass-throughs plus a
 * sixth that a fifth kind has to remember to add. `CardFormDialog` — which is the only thing that
 * knows a fill is in progress — provides it.
 *
 * **Unlike the kind label, absence is legitimate and must not throw.** Almost every card is written
 * with no instant known in advance; `null` is that case, and the frame then opens the time box at
 * `clockNow()` exactly as it always has. A broker clock that could not be measured produces `null`
 * here too, which is the whole of D-276: nothing claims an instant it could not derive.
 *
 * ## Why this exists at all
 *
 * The form used to be told the deal's instant *after* the fact — the dialog overwrote the
 * `occurred_at` the form had composed, on the way to the server. So the box showed his own wall
 * clock while the row stored the broker's, and **a time he corrected in that box was discarded with
 * nothing to say so** (the owner's finding, 2026-10-07: a deal stamped 11:35:33 at a measured +03:00
 * opened the form at 11:57, his wall clock, instead of 12:05). The instant is one value and the form
 * owns it; this is how the form gets told before it opens rather than after it submits.
 */
export const SeededInstantContext = createContext<string | null>(null)

/** The instant this form opens with, or `null` when nothing supplied one. */
export function useSeededInstant(): string | null {
  return useContext(SeededInstantContext)
}
