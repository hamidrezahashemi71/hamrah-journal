import { hasFired, positionSubject, type TradeNotes } from './facts.ts'
import { localMinuteOf } from './r6-r7-openings.ts'
import type { GuardRule } from './rule.ts'

/**
 * **R17 — a position is fully closed and its `#trade` still lacks what is his to write** (5L-B; spec §3 L-B, and the
 * owner's rulings of 2026-10-11: at the position's last exit deal, only if missing — never at entry).
 *
 * The guard writes the `#trade` when the position opens, so he may write the reason and name the setup before he knows
 * the outcome; this asks only when the position is gone and he has not. "The last exit" is the position no longer
 * being open: a partial close leaves it open, and asks nothing.
 *
 * **It fires for an empty reason or an untagged setup** — the two he can do while the trade is open — **and its one
 * sentence names whatever is missing, the plan answer too** (session 6, D-453). An unanswered "did I follow my plan?"
 * alone never fires it: that cannot be answered before the exit, so it would fire on every trade he closes.
 *
 * **And since GREEN-3 (D-687) for an exit that says nothing**: a `#result` closing it whose reason is OTHER — his own, or
 * MetaTrader's when he gave none — with an empty note. 14 of 25 results said OTHER (JOURNAL_REVIEW §5 G6).
 * `missing` holds the parts in a fixed order, joined by `+`.
 *
 * Level 2 — the phone and the Windows notification start there (D-407; the spec's "level 1 + phone" does not exist).
 * Once per position. Silent while automatic recording is switched off: the reminder is for the cards it wrote.
 * A position with no `#trade` in the journal — he deleted it, or it could not be written (R19) — is not asked about.
 */
export const R17_PARTS = ['reason', 'setup', 'adherence', 'exit'] as const
export type R17Part = (typeof R17_PARTS)[number]

/** What a closed trade's card still lacks, in the order the sentence says it. */
export function missingOf(notes: TradeNotes): R17Part[] {
  const has: Record<R17Part, boolean> = { reason: notes.has_reason, setup: notes.has_setup, adherence: notes.has_adherence, exit: notes.has_exit }
  return R17_PARTS.filter((part) => !has[part])
}

/** The parts a stored alert names. A row written before session 6 names none: it was about the reason, and reads so. */
export function partsOf(missing: unknown): R17Part[] {
  const named = typeof missing === 'string' ? missing.split('+') : []
  const parts = R17_PARTS.filter((part) => named.includes(part))
  return parts.length === 0 ? ['reason'] : parts
}

export const r17WriteTheReason: GuardRule = {
  id: 'R17',
  judge({ facts, figures, fired }) {
    if (facts.settings.auto_record !== 1) return []
    if (figures === null) return 'unavailable'
    const open = new Set(facts.positions.map((position) => position.ticket))
    const seen = new Set<number>()
    return figures.closings.flatMap((deal) => {
      const subject = positionSubject(deal.position_id)
      const trade = facts.trades.get(deal.position_id)
      if (seen.has(deal.position_id) || open.has(subject) || trade === undefined || hasFired(fired, 'R17', subject, 0)) return []
      if (trade.has_reason && trade.has_setup && trade.has_exit) return []
      seen.add(deal.position_id)
      return [{
        rule: 'R17' as const, level: 2 as const, subject, step: 0,
        measured: {
          symbol: deal.symbol, local_minute: localMinuteOf(trade.opened_broker_time_unix, facts.brokerOffsetMinutes, facts.localOffsetMinutes),
          missing: missingOf(trade).join('+'),
        },
      }]
    })
  },
}
