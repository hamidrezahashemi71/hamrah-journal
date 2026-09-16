import { netMinor } from '../../shared/money.ts'
import { compareCards } from './ordering.ts'

/**
 * The balance. SPEC.md §4.
 *
 *   balance_after(t) = initial_balance_minor
 *                    + Σ profit_minor over RESULT cards with occurred_at <= t
 *                    − Σ loss_minor   over RESULT cards with occurred_at <= t
 *
 * Pure: no SQL, no `fs`, no clock. It does not know what SQLite is, which is why its test is a
 * table of integers and a hand-computed answer.
 *
 * **Nothing caches this.** Editing a Result card from three weeks ago corrects every later
 * balance for free, because no stale copy exists to correct (D-003). At one user and a few
 * thousand rows, recomputing costs nothing worth measuring.
 */

/** Just enough of a RESULT card to place it in the sequence and add it up. */
export interface BalanceInput {
  id: string
  occurred_at: string
  profit_minor: number | null
  loss_minor: number | null
  sort_index: number
}

export interface BalancePoint {
  id: string
  balance_after_minor: number
}

// The order the balance accumulates in is THE order cards are shown in — not a second opinion
// about it. Restating the comparator here once meant two places to fix when it turned out to be
// wrong, so it is imported instead.

/** The balance after each RESULT card, in order. Integer arithmetic throughout. */
export function runningBalance(
  initialBalanceMinor: number,
  results: readonly BalanceInput[],
): BalancePoint[] {
  let balance = initialBalanceMinor

  return [...results].sort(compareCards).map((card) => {
    // `netMinor` throws on a card with no money rather than counting it as zero — see its note.
    balance += netMinor(card)
    return { id: card.id, balance_after_minor: balance }
  })
}

/** The balance after every result — what the account and month headers show. */
export function currentBalance(
  initialBalanceMinor: number,
  results: readonly BalanceInput[],
): number {
  return results.reduce(
    (balance, card) => balance + netMinor(card),
    initialBalanceMinor,
  )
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
 */
export type DayLossInput = BalanceInput & { readonly day: string }

export interface DayLoss {
  readonly day_net_minor: number
  readonly balance_at_day_start_minor: number
}

export function dayLoss(initialBalanceMinor: number, results: readonly DayLossInput[], day: string): DayLoss {
  let net = 0
  let start = initialBalanceMinor
  for (const card of results) {
    // `YYYY-MM-DD` compares as a string in calendar order; the schema holds every `day` to that shape.
    if (card.day === day) net += netMinor(card)
    else if (card.day < day) start += netMinor(card)
  }
  return { day_net_minor: net, balance_at_day_start_minor: start }
}
