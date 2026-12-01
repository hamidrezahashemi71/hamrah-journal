import { createContext } from 'react'

import { clockNow, clockTime, composeOccurredAt, instantDateOf } from './time.ts'

/**
 * **What a card made under another opens its time with** (UX-12 item 7, D-1115) — the clock, as every new card (UX rule 3),
 * unless that instant would be before its parent's: on a past day's tab, or under a card written for later. Then the
 * parent's own moment, **to its second**: a trade MetaTrader stamped 12:05:33 and a note composed at 12:05 would be refused
 * for being a half minute too early. In the parent's own minute a tie is newer by the order of writing.
 *
 * Pure: the clock is handed in. `keep` is the instant the form composes from while the minute is not touched
 * (`composeOccurredAt`'s `previous`); absent, the card takes this machine's clock and offset like any other.
 */
export interface Opening {
  readonly time: string
  readonly date: string
  readonly keep: string | undefined
}

export function childOpening(now: Date, day: string, parentInstant: string): Opening {
  const time = clockNow(now)
  if (Date.parse(composeOccurredAt(day, time, undefined, now)) >= Date.parse(parentInstant)) return { time, date: day, keep: undefined }
  return { time: clockTime(parentInstant), date: instantDateOf(parentInstant, day), keep: parentInstant }
}

/** The instant of the card a new one is being made under; null for every other form. Provided by `CardFormBody`. */
export const ParentInstantContext = createContext<string | null>(null)
