import { balanceEffectMinor, pnlEffectMinor, type BalanceCard } from '../../shared/card-kinds/balance.ts'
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
 *   day_net_minor              = Σ P/L of the cards **filed under** the day                (`pnlEffectMinor`)
 *   balance_at_day_start_minor = opening + Σ balance effect of those **filed under an earlier day** (`balanceEffectMinor`)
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
 * **Since D-340 (23B-3) the net is P/L, not balance**: the two price lists are equal for every kind today, and part
 * the day a deposit is a card — it raises a later day's start, and never a day's net.
 */
export type DayLossInput = BalanceInput & { readonly day: string }

export interface DayLoss {
  readonly day_net_minor: number
  readonly balance_at_day_start_minor: number
}

/**
 * **The two prices a day's loss is judged on, kept apart** (D-340, owner's ruling; day 23B-3). The day's net is
 * **profit or loss** — a deposit or a withdrawal is neither, so it never enters the numerator of the daily-loss %.
 * The day's start is **the balance**, deposits included (owner's ruling, 2026-10-08): the denominator is what the
 * account held when the day began, the same figure a past-day risk % is measured against.
 */
export interface DayPricing {
  readonly pnl: (card: BalanceCard) => number | null
  readonly balance: (card: BalanceCard) => number | null
}

/**
 * `dayLoss` over a pricing — the registry's in production (`dayLoss` below). Built this way so the day-loss test can
 * hold D-340 with a card that moves the balance and not P/L **before** the `#balance` kind is registered (23B-4); the
 * production path has no seam.
 */
export function dayLossPricedBy(pricing: DayPricing) {
  return (initialBalanceMinor: number, cards: readonly DayLossInput[], day: string): DayLoss => {
    // `YYYY-MM-DD` compares as a string in calendar order; the schema holds every `day` to that shape. A card that
    // moves nothing (a `null` price) is left out, never added as zero.
    const sum = (priced: readonly (number | null)[]): number =>
      priced.reduce<number>((total, minor) => (minor === null ? total : total + minor), 0)
    return {
      day_net_minor: sum(cards.filter((card) => card.day === day).map(pricing.pnl)),
      balance_at_day_start_minor: initialBalanceMinor + sum(cards.filter((card) => card.day < day).map(pricing.balance)),
    }
  }
}

export const dayLoss = dayLossPricedBy({ pnl: pnlEffectMinor, balance: balanceEffectMinor })

/**
 * **The balance a day started from** (owner's ruling, day 23B-3) — what a card synced onto a **past** day freezes as
 * its risk denominator, never today's balance (D-345's "kept for his ruling", now ruled). The same figure the
 * daily-loss limit divides by, through the same function, so a past day's risk % and its loss % share one base.
 */
export function balanceAtDayStart(initialBalanceMinor: number, cards: readonly DayLossInput[], day: string): number {
  return dayLoss(initialBalanceMinor, cards, day).balance_at_day_start_minor
}

/**
 * **The balance a day closed on** (STATS-1A, D-895) — the opening balance plus every balance effect filed under the day
 * or an earlier one: `balanceAtDayStart`'s sum, the day's own cards included. Deposits too, as the header's balance:
 * this is a balance, never a P/L (D-340). By `day`, never by `occurred_at`. The equity curve's balance line.
 */
export function balanceAtDayEnd(initialBalanceMinor: number, cards: readonly DayLossInput[], day: string): number {
  return effects(cards.filter((card) => card.day <= day)).reduce((balance, { minor }) => balance + minor, initialBalanceMinor)
}
