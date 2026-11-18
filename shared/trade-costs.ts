/**
 * **What the broker charged a trade, as far as it was recorded** (UX-10B item 7, D-1018). Pure.
 *
 * A #trade holds its opening deal's commission and swap; each live #result that settles it holds its closing deal's. The
 * sum is of the recorded ones only: a card with none recorded adds nothing, so a synced trade settled by a typed #result
 * shows the entry's costs alone. **Nothing recorded is null, never 0** — a charge nobody read is not a charge of zero.
 *
 * These are parts of `net`, already inside it (`tradeOutcome`): a figure beside the net, never added to it again.
 */
export interface CostCard {
  readonly commission_minor: number | null
  readonly swap_minor: number | null
}

export interface RecordedCosts {
  readonly commission_minor: number | null
  readonly swap_minor: number | null
}

function recordedSum(minors: readonly (number | null)[]): number | null {
  const recorded = minors.filter((minor) => minor !== null)
  return recorded.length === 0 ? null : recorded.reduce((total, minor) => total + minor, 0)
}

export function recordedCosts(trade: CostCard, closes: readonly CostCard[]): RecordedCosts {
  const cards = [trade, ...closes]
  return {
    commission_minor: recordedSum(cards.map((card) => card.commission_minor)),
    swap_minor: recordedSum(cards.map((card) => card.swap_minor)),
  }
}
