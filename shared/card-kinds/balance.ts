import { CARD_KIND_LIST, CARD_KINDS } from './index.ts'
import type { BalanceColumn, BalanceTerm, CardKindId } from './types.ts'

/**
 * **What one card does to the balance — the one contribution function** (R-b, D-312; day 23B-1c).
 *
 * The running balance, the current balance, a day's starting balance, the permanent-delete dialog and D-312's check
 * all ask this, so no two of them can disagree about what a card is worth. It reads the kind's `balanceTerms` off the
 * registry and names no kind (rule 7).
 *
 * `null` means **the card moves nothing**: a kind with no terms, or a `#trade` with no cost recorded. It is
 * not zero, and a running balance gives such a card no point of its own. A recorded zero (an intraday swap of
 * 0.00) is a real zero and counts.
 *
 * A `refuse` term that is NULL throws, exactly as `netMinor` does and for its reason: a `#result` with no
 * profit column is a state the schema and the DDL both forbid, and a loud failure is better than a quiet
 * wrong balance.
 *
 * **Never a profit or a loss** (D-340, day 23B-3). A deposit moves the balance and is not P/L; once the `#balance`
 * kind exists, this function counts it. Every P/L figure — the day's net, the daily-loss %, and any drawdown, high,
 * profit lock or statistic to come — asks `pnlEffectMinor` below, and `balance-callers.test.ts` holds who may import
 * this one.
 */
export type BalanceCard = { readonly id: string; readonly kind: CardKindId } & {
  readonly [column in BalanceColumn]: number | null
}

export function balanceEffectMinor(card: BalanceCard): number | null {
  return effectOf(card, CARD_KINDS[card.kind].balanceTerms, 'balance')
}

/**
 * **What one card does to PROFIT OR LOSS** (D-340, day 23B-3): the kind's `pnlTerms`, priced exactly as the balance
 * prices its terms — same NULL rules, same `null` for a card that moves nothing. Equal to `balanceEffectMinor` for
 * every kind today; a `#balance` card (23B-4) is `null` here and counted there.
 */
export function pnlEffectMinor(card: BalanceCard): number | null {
  return effectOf(card, CARD_KINDS[card.kind].pnlTerms, 'P/L')
}

/**
 * A card priced by a list of terms. Shared by both views so a NULL is treated one way in both — dropped by
 * `flatMap` when not recorded (never `?? 0`), thrown on when the kind requires the column.
 */
export function effectOf(card: BalanceCard, terms: readonly BalanceTerm[], counted: string): number | null {
  const minors = terms.flatMap((term) => {
    const minor = card[term.column]
    if (minor !== null) return [term.sign * minor]
    if (term.whenAbsent === 'refuse') {
      throw new Error(`card ${card.id} has no ${term.column}, which its kind counts in the ${counted}`)
    }
    return []
  })
  return minors.length === 0 ? null : minors.reduce((total, minor) => total + minor, 0)
}

/** The kinds whose cards may move the balance — what the balance query selects. Read off the registry. */
export const BALANCE_KIND_IDS: readonly CardKindId[] = CARD_KIND_LIST.filter(
  (kind) => kind.balanceTerms.length > 0,
).map((kind) => kind.id)
