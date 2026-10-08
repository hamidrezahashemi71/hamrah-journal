import { balanceEffectMinor, type BalanceCard } from '../../shared/card-kinds/balance.ts'
import { compareCards } from './ordering.ts'

/**
 * The balance. SPEC.md §4, as R-b amended it (D-312, day 23B-1c).
 *
 *   balance_after(t) = initial_balance_minor
 *                    + Σ effect of every balance-affecting card with occurred_at <= t
 *
 * where a card's effect is `balanceEffectMinor`: a `#result`'s net (profit − loss), a `#trade`'s own
 * commission + swap, as the registry's `balanceTerms` say. **One function decides what a card is worth**, and
 * all three figures here go through it, so the running balance, the header and a day's loss cannot disagree.
 *
 * Pure: no SQL, no `fs`, no clock. It does not know what SQLite is, which is why its test is a
 * table of integers and a hand-computed answer.
 *
 * **Nothing caches this.** Editing a Result card from three weeks ago corrects every later
 * balance for free, because no stale copy exists to correct (D-003). At one user and a few
 * thousand rows, recomputing costs nothing worth measuring.
 */

/** Just enough of a balance-affecting card to place it in the sequence and add it up. */
export type BalanceInput = BalanceCard & {
  readonly occurred_at: string
  readonly sort_index: number
}

/** Each card that moves the balance, with what it moved it by — a card that moves nothing is left out. */
function effects<T extends BalanceInput>(cards: readonly T[]): { card: T; minor: number }[] {
  return cards.flatMap((card) => {
    const minor = balanceEffectMinor(card)
    return minor === null ? [] : [{ card, minor }]
  })
}

export interface BalancePoint {
  id: string
  balance_after_minor: number
}

// The order the balance accumulates in is THE order cards are shown in — not a second opinion
// about it. Restating the comparator here once meant two places to fix when it turned out to be
// wrong, so it is imported instead.

/**
 * The balance after each card that moved it, in order. Integer arithmetic throughout. A `#trade` with no cost
 * recorded moved nothing and gets no point; `balanceEffectMinor` throws on a `#result` with no money rather
 * than counting it as zero — see its note.
 */
export function runningBalance(
  initialBalanceMinor: number,
  cards: readonly BalanceInput[],
): BalancePoint[] {
  let balance = initialBalanceMinor

  return effects([...cards].sort(compareCards)).map(({ card, minor }) => {
    balance += minor
    return { id: card.id, balance_after_minor: balance }
  })
}

/** The balance after every card that moved it — what the account and month headers show. */
export function currentBalance(
  initialBalanceMinor: number,
  cards: readonly BalanceInput[],
): number {
  return effects(cards).reduce((balance, { minor }) => balance + minor, initialBalanceMinor)
}

/**
 * **A day's realised result, and the balance that day started from** — the two figures the daily loss limit is
 * judged on (audit §3.1; 14, D-205). The judging is `shared/day-limit.ts`.
 *
 *   day_net_minor              = Σ net of balance-affecting cards **filed under** the day
 *   balance_at_day_start_minor = opening + Σ net of those **filed under an earlier day**
 *
 * **By `day`, never by `occurred_at`** — the banner in ARCHITECTURE.md §6. A result written at 00:20 about the New
 * York close is filed under yesterday, belongs to yesterday's loss, and must not be charged to today's. A card
 * filed under a later day counts in neither figure.
 *
 * The start, and not the live balance, because a denominator that shrinks as the day's losses land makes the
 * percentage climb for the wrong reason. Pure, recomputed on every read, stored nowhere (D-003). Nothing here reads
 * whether a trade was closed or how — only money already recorded against a day.
 *
 * **A day's net includes its trades' own costs since R-b** (D-312, 23B-1c): the entry commission left the account
 * that day, and the same function that prices a card for the balance prices it here, so the two cannot disagree.
 */
export type DayLossInput = BalanceInput & { readonly day: string }

export interface DayLoss {
  readonly day_net_minor: number
  readonly balance_at_day_start_minor: number
}

export function dayLoss(initialBalanceMinor: number, cards: readonly DayLossInput[], day: string): DayLoss {
  let net = 0
  let start = initialBalanceMinor
  for (const { card, minor } of effects(cards)) {
    // `YYYY-MM-DD` compares as a string in calendar order; the schema holds every `day` to that shape.
    if (card.day === day) net += minor
    else if (card.day < day) start += minor
  }
  return { day_net_minor: net, balance_at_day_start_minor: start }
}
