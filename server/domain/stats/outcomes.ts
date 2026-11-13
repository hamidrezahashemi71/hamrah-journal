import type { MistakeId } from '../../../shared/mistakes/index.ts'
import { OUTCOME_PARTS, type OutcomePart, type Outcomes } from '../../../shared/schemas/stats-layout.ts'
import type { StatsReport } from '../../../shared/schemas/stats.ts'
import { shareBp } from './arithmetic.ts'
import type { ClosedTrade } from './cells.ts'
import { closeReasons } from './execution.ts'

/** The owner's tag for a close taken before the target (SMB7-A) — the split's "exit before target" (the queue's mapping). */
const EARLY_EXIT_TAG: MistakeId = 'EXITED_EARLY'

/**
 * **Breakeven** (his Q4, 2026-11-13): every close's one reason is his «سر به سر» (`BE_STOP`), or the net is exactly 0. A
 * partial at the target then a break-even stop is not one — not every close is BE_STOP — and goes by its net.
 */
export function isBreakeven(trade: ClosedTrade): boolean {
  const reasons = closeReasons(trade)
  return trade.figure.net_minor === 0 || (reasons.length > 0 && reasons.every((reason) => reason === 'BE_STOP'))
}

/**
 * **Which part of the split a closed trade is in** (STATS-1C B3, D-987), tested in this order — the first that holds:
 * outside plan (`setup_outside` Y, the account's setup lock as it stands), exit before target (his `EXITED_EARLY` tag),
 * breakeven, win (net > 0), loss. Exactly one part each. The part never touches a trade's money or R: a breakeven trade
 * keeps its real R in every expectancy figure (his Q4).
 */
export function outcomeOf(trade: ClosedTrade): OutcomePart {
  if (trade.setup_outside === true) return 'outside_plan'
  if (trade.mistake_tags.includes(EARLY_EXIT_TAG)) return 'early_exit'
  if (isBreakeven(trade)) return 'breakeven'
  return trade.figure.net_minor > 0 ? 'win' : 'loss'
}

/** The split, in the bar's order, each part's n and its share of every closed trade. */
export function outcomesOf(closed: readonly ClosedTrade[]): Outcomes {
  const of = closed.map(outcomeOf)
  return {
    n: closed.length,
    parts: OUTCOME_PARTS.map((part) => {
      const n = of.filter((one) => one === part).length
      return { part, n, share_bp: shareBp(n, closed.length) }
    }),
  }
}

/** **The win rate** (B1, and beside the split — his Q4): net > 0 over every closed trade, whatever its part. */
export function winRateOf(closed: readonly ClosedTrade[]): StatsReport['win_rate'] {
  const wins_n = closed.filter((trade) => trade.figure.net_minor > 0).length
  return { n: closed.length, wins_n, bp: shareBp(wins_n, closed.length) }
}
