import type { CardGround } from '../../../../design/index.ts'
import type { LiveSign } from '../../../live-trade/index.ts'
import { outcomeGroundOf } from '../outcomeGround.ts'
import type { TradeOutcome } from './outcome/useTradeOutcome.ts'

type Reading = Pick<TradeOutcome, 'outcome' | 'veiled'>

/**
 * **A #trade's ground** (UX-13 item 2, note #N-X4FHS item 7; D-1151): its whole net's sign once it is closed WHOLE —
 * `planOutcomeOf`, the reading its plan's ground takes, so a plan and its trade wear one colour — and plain while it is
 * open or closed in part, typed and so never read as closed, at a breakeven, or while the day of its last close is
 * veiled. **Open and live in MetaTrader, it breathes** (UX-13 item 3, his Q1 = A; D-1165) — the sign's one answer
 * (`useLiveSign`), as a plan breathes while its order is there; «cannot be told» stays still.
 */
export function tradeGroundOf(reading: Reading, live: LiveSign = 'none'): CardGround {
  if (reading.outcome.state === 'closed') return outcomeGroundOf(reading.outcome.net_minor, reading.veiled)
  return live === 'live' ? 'breathing' : 'plain'
}

/**
 * **A #trade's one figure in «فشرده»** (UX-13 Q3 = B, the owner's ruling of 2026-11-26): its whole net — only once closed
 * whole, never the part-closed net its outcome line prints — and null otherwise, so the row carries no figure at all.
 */
export function tradeCompactNetOf(reading: Reading): number | null {
  return reading.outcome.state === 'closed' ? reading.outcome.net_minor : null
}
