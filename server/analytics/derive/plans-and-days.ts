import { hypoRHundredths } from '../../../shared/hypo-r.ts'
import { definitionFor } from '../../../shared/instrument-definition.ts'
import { initialRiskMinor } from '../../../shared/trade-outcome.ts'
import { setupName, setupParts } from '../../domain/day-export/csv.ts'
import type { DayReviewInput } from '../../domain/day-review/input.ts'
import { planFacts } from '../../domain/day-review/plans.ts'
import { tradeFacts } from '../../domain/day-review/trades.ts'
import { dayBalanceCells, type AccountReads } from './account.ts'
import { blankToNull, countCell, hundredthsCell, moneyCell, type Cells } from './cells.ts'
import { DatasetIncoherent } from '../dataset-error.ts'

/**
 * **The derived columns of the day's plans, keyed by card id** (D-793) — the state and outcome the card shows
 * (`planFacts`), so an untaken plan is a row with its reason: closed, not_taken beside a filled alternative, missed, or
 * still open. Its risk is `initialRiskMinor`, the same money a trade's R is measured by. PLAY-1A (D-991, D-994): its
 * play — the setup's name and version apart — and a missed plan's hypothetical R (`hypoRHundredths`), never money.
 */
export function derivePlans(input: DayReviewInput): Map<string, Cells> {
  const rows = new Map<string, Cells>()
  for (const fact of planFacts(input).rows) {
    const card = input.cards.find((one) => one.id === fact.card_id)
    if (card === undefined) throw new DatasetIncoherent(`plan ${fact.card_id} has facts but no card of the day`)
    const play = setupParts(input.setups, card.setup_id)
    rows.set(card.id, {
      risk_at_entry: moneyCell(initialRiskMinor(card, definitionFor(input.instruments, card.symbol) ?? undefined)),
      setup: blankToNull(setupName(input.setups, card.setup_id)),
      state: fact.state,
      outcome: fact.outcome,
      setup_name: blankToNull(play.name),
      setup_version: blankToNull(play.version),
      hypo_r: hundredthsCell(hypoRHundredths(card, card.hypo_outcome)),
    })
  }
  return rows
}

/**
 * **The day's sums, as the daily review counts them** (`tradeFacts`) — net beside Σ R, never one without the other (R5) —
 * and, since STATS-1A, its balance and the firm's two limits (`dayBalanceCells`, D-895).
 */
export function deriveDay(input: DayReviewInput, account: AccountReads): Cells {
  const trades = tradeFacts(input)
  return {
    trades_n: countCell(trades.n),
    closed_n: countCell(trades.closed_n),
    net: moneyCell(trades.net_minor),
    r_sum: hundredthsCell(trades.r_sum_hundredths),
    r_n: countCell(trades.r_n),
    ...dayBalanceCells(account, input.day),
  }
}
