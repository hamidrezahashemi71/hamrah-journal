import { pnlEffectMinor } from '../../shared/card-kinds/balance.ts'
import { settlementCounts } from '../../shared/card-kinds/index.ts'
import type { DayLossInput } from './balance.ts'

/**
 * **A day tab's money mark** (FIELD-1A item 1, D-573): how many trades closed on the day, and the day's net.
 *
 *   closed_n   = the day's cards of the kind that settles another — results (`settlementCounts`, the registry's)
 *   net_minor  = Σ `pnlEffectMinor` over the day's cards — the day header's own `day_net_minor` (`dayLoss`), so the
 *                tab and the day it opens can never disagree; a `#trade`'s commission and swap count on its own day
 *
 * `net_minor` is null on a day with no closed trade: such a day carries no colour, even when an opening commission
 * moved its P/L (owner's ruling, 2026-10-18). A null-priced card is left out, never counted as zero.
 *
 * Pure: the caller passes the cards it already read for the balance. Derived on every read, stored nowhere (rule 2).
 */
export interface DayMoneyMark {
  readonly closed_n: number
  readonly net_minor: number | null
}

export function monthDayTally(cards: readonly DayLossInput[], month: string): Map<string, DayMoneyMark> {
  const byDay = new Map<string, DayLossInput[]>()
  for (const card of cards) {
    if (!card.day.startsWith(`${month}-`)) continue
    byDay.set(card.day, [...(byDay.get(card.day) ?? []), card])
  }

  const marks = new Map<string, DayMoneyMark>()
  for (const [day, dayCards] of byDay) {
    const closed = settlementCounts(dayCards.map((card) => card.kind))?.settled ?? 0
    // A card that moves nothing is left out, never added as zero — the same sum `dayLoss` takes.
    const net = dayCards.flatMap((card) => pnlEffectMinor(card) ?? []).reduce((total, minor) => total + minor, 0)
    marks.set(day, { closed_n: closed, net_minor: closed === 0 ? null : net })
  }
  return marks
}
