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

/**
 * Deterministic order: the instant, then position within the day, then the id.
 *
 * Both tiebreakers earn their place. Two cards saved in the same second are common — one is the
 * result, the next is the note about it — and without a total order the running column silently
 * reorders itself between two renders of the same data.
 */
function byBalanceOrder(a: BalanceInput, b: BalanceInput): number {
  if (a.occurred_at !== b.occurred_at) return a.occurred_at < b.occurred_at ? -1 : 1
  if (a.sort_index !== b.sort_index) return a.sort_index - b.sort_index
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

/** The balance after each RESULT card, in order. Integer arithmetic throughout. */
export function runningBalance(
  initialBalanceMinor: number,
  results: readonly BalanceInput[],
): BalancePoint[] {
  let balance = initialBalanceMinor

  return [...results].sort(byBalanceOrder).map((card) => {
    balance += (card.profit_minor ?? 0) - (card.loss_minor ?? 0)
    return { id: card.id, balance_after_minor: balance }
  })
}

/** The balance after every result — what the account and month headers show. */
export function currentBalance(
  initialBalanceMinor: number,
  results: readonly BalanceInput[],
): number {
  return results.reduce(
    (balance, card) => balance + (card.profit_minor ?? 0) - (card.loss_minor ?? 0),
    initialBalanceMinor,
  )
}
