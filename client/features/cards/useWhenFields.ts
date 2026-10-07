import { useState } from 'react'

import type { Card } from '../../../shared/schemas/card.ts'
import { useSeededInstant } from './seededInstant.ts'
import { clockNow, clockTime, composeOccurredAt, instantDateOf } from './time.ts'

/**
 * **The three "when" values every card form holds, and the two rules about how they relate** — lifted
 * out of `CardFormFrame` on 21C, when the frame would otherwise have grown past its line ceiling.
 *
 * The extraction is not tidying for its own sake: this is the subject of the defect class this codebase
 * has got wrong four times (`SPEC.md`, "A recurring defect class"), and all of it now sits in one small
 * module beside `time.ts`, which holds the arithmetic. `CardWhenFields` was already split out for the
 * *rendering*; this is the state behind it.
 *
 * **`day` and `occurred_at` are independent.** `day` is the tab a card is filed under; the instant is
 * when it happened, and it carries its own offset. They legitimately disagree — an entry written at
 * 00:15 about the New York close belongs on yesterday's tab and still happened after yesterday's 23:30
 * card. D-024, D-026 and D-045 were each a version of deriving one from the other.
 */

/** What a form needs back: the values, the two rules, and the baseline a draft is measured against. */
export interface WhenFields {
  day: string
  /** Changing the tab. Guarded — see `changeDay` below; never call `setDay` instead. */
  changeDay: (day: string) => void
  /** The instant's own date. Always a date; whether it is *shown* is `shownInstantDate`. */
  instantDate: string
  setInstantDate: (date: string) => void
  time: string
  setTime: (time: string) => void
  /**
   * The instant's date for the form to render, or `null` when there is no instant yet and so nothing to
   * correct — a third date box on the fast path would be a keystroke charged on every entry (UX rule 9).
   */
  shownInstantDate: string | null
  /** The instant this form opened with, or `null`. What `CardWhenFields`' **Now** button is judged against. */
  opening: string | null
  /** The time the form opened with, captured once — the draft baseline needs the *same* value. */
  initialTime: string
  /** The instant to save. Throws when the time box does not read as a clock (`composeOccurredAt`). */
  compose: (normalisedTime: string) => string
}

export function useWhenFields(card: Card | undefined, initialDay: string): WhenFields {
  /**
   * **The instant this form opens with, or `null` when there is not one yet** (21C).
   *
   * Every line below that used to ask `card === undefined` was really asking *is there an instant yet?*,
   * and the two questions came apart the moment a `#trade` could be filled from an executed deal: a new
   * card that nonetheless knows exactly when it happened. So the question is asked once, here, by the
   * name of the thing it is about — `seededInstant.ts` says why it arrives as a context.
   *
   * An edit takes precedence over a seed because the two cannot both be present: a fill writes a new
   * card. Written as a `??` rather than a branch so that neither can be forgotten.
   */
  const seededInstant = useSeededInstant()
  const opening = card?.occurred_at ?? seededInstant
  const instantDay = card?.day ?? initialDay

  const [day, setDay] = useState(card?.day ?? initialDay)

  /**
   * The time auto-fills from the system clock on a card with no instant yet (UX rule 3), and otherwise
   * shows the digits that instant was written with — read off the string, never through `Date` (D-041).
   *
   * Captured once, and kept, because the draft baseline needs the *same* value: recomputing `clockNow()`
   * each render would make the baseline fingerprint change every time the minute ticked over, and the
   * form would save a draft of an untouched dialog once a minute.
   */
  const [initialTime] = useState(() => (opening === null ? clockNow() : clockTime(opening)))
  const [time, setTime] = useState(initialTime)
  const [instantDate, setInstantDate] = useState(() =>
    opening === null ? initialDay : instantDateOf(opening, instantDay),
  )

  /**
   * On a card with **no instant yet** the tab is when it happened — there is nothing recorded to
   * preserve, and the "Happened on" field is not shown because there is nothing to correct.
   *
   * This is the one place a journal day writes to an instant's date, it is guarded, and it exists only
   * for cards that do not have one yet. On an edit the two are independent and this must not fire
   * (D-049) — **and nor may it on a card filled from a deal** (21C): the broker stamped that instant, and
   * moving the tab must not silently restamp it with the tab's date. `opening` is what tells the two
   * apart. Keeping the coupling here rather than in a ternary at the submit site means `compose` below is
   * unconditional — there is no branch there for a later reader to "simplify" into the defect this whole
   * decision exists to prevent.
   */
  function changeDay(next: string): void {
    setDay(next)
    if (opening === null) setInstantDate(next)
  }

  return {
    day,
    changeDay,
    instantDate,
    setInstantDate,
    time,
    setTime,
    shownInstantDate: opening === null ? null : instantDate,
    opening,
    initialTime,
    // `opening`, not `card?.occurred_at`: on a deal fill it is the broker-derived instant, and it is what
    // carries the offset and the stored second — so 12:05 round-trips as 12:05:33.
    compose: (normalisedTime) => composeOccurredAt(instantDate, normalisedTime, opening ?? undefined),
  }
}

/** What the three values are with no draft applied — so "nothing was typed" stays distinguishable. */
export function whenBaseline(when: WhenFields, card: Card | undefined, initialDay: string): {
  day: string
  instantDate: string
  time: string
} {
  return {
    day: card?.day ?? initialDay,
    instantDate: when.opening === null ? initialDay : instantDateOf(when.opening, card?.day ?? initialDay),
    time: when.initialTime,
  }
}
