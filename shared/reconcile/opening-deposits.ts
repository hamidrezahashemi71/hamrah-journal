import type { BalanceDeal, Deal } from '../schemas/deal.ts'

/**
 * **Which deposits and withdrawals the account's initial balance already holds** (owner's ruling, day 23B-2: the
 * exact-sum rule). Pure.
 *
 * His 53196379 was funded by ten deposits of 1,000.00 on its first morning, and its initial balance is 10,000.00 —
 * the same money. Synced as rows beside that balance, it would count twice. Two rules decide, and nothing else:
 *
 * 1. **Before the day the account opened** — a balance row on a local day before `opened_on` is inside the initial
 *    balance by definition: it is the balance at the start of that day (ADDENDUM_balance_and_adjustments §5).
 * 2. **On or after it, before the first trade** — the balance rows stamped before the account's first trading deal
 *    of that period are the initial balance **only if their sum equals it exactly**. No tolerance, no subset, no
 *    "close enough": if they do not add up to the cent, **none** is covered and each is named — a withdrawal
 *    included, which is why the sum is signed.
 *
 * Every other balance row — any deposit or withdrawal after the first trade — is **never** absorbed. It is money the
 * journal does not hold yet, and the reconciliation names it (it becomes a syncable row with the `#balance` kind,
 * day 23B-3).
 *
 * Which local day a row is on needs the measured clock; `dayOf` is null without it, and then rule 1 cannot be
 * applied — every row in the read is judged by rule 2 alone, which can only cover less, never more.
 */
export interface OpeningDeposits {
  /** Rows the initial balance holds: before `opened_on` (rule 1), or the exact opening sum (rule 2). */
  readonly covered: readonly BalanceDeal[]
  /** Rows the journal does not hold — each a cause the reconciliation names. */
  readonly uncovered: readonly BalanceDeal[]
}

export interface OpeningDepositsInput {
  readonly balanceDeals: readonly BalanceDeal[]
  /** The trading deals of the read — only their broker stamps are asked. */
  readonly deals: readonly Pick<Deal, 'broker_time_unix'>[]
  readonly openedOn: string
  readonly initialBalanceMinor: number
  /** The local day of a broker stamp, or null when the clock is not measured. */
  readonly dayOf: ((stamp: number) => string) | null
}

export function openingDeposits(input: OpeningDepositsInput): OpeningDeposits {
  const { openedOn, dayOf } = input
  const inPeriod = (stamp: number): boolean => dayOf === null || dayOf(stamp) >= openedOn
  const ordered = [...input.balanceDeals].sort((a, b) => a.broker_time_unix - b.broker_time_unix || a.ticket.localeCompare(b.ticket))

  const before = ordered.filter((row) => !inPeriod(row.broker_time_unix))
  const during = ordered.filter((row) => inPeriod(row.broker_time_unix))
  const trades = input.deals.map((deal) => deal.broker_time_unix).filter(inPeriod)
  const firstTrade = trades.length === 0 ? Number.POSITIVE_INFINITY : Math.min(...trades)

  const opening = during.filter((row) => row.broker_time_unix < firstTrade)
  const sum = opening.reduce((total, row) => total + row.amount_minor, 0)
  const exact = opening.length > 0 && sum === input.initialBalanceMinor

  return {
    covered: [...before, ...(exact ? opening : [])],
    uncovered: during.filter((row) => !exact || !opening.includes(row)),
  }
}
