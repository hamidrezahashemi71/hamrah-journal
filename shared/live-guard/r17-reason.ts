import { hasFired, positionSubject } from './facts.ts'
import { localMinuteOf } from './r6-r7-openings.ts'
import type { GuardRule } from './rule.ts'

/**
 * **R17 — a position is fully closed and its `#trade` still has no reason** (5L-B; spec §3 L-B, and the owner's ruling
 * of 2026-10-11: at the position's last exit deal, only if the note is still empty — never at entry).
 *
 * The guard writes the `#trade` when the position opens, so he may write the reason before he knows the outcome; this
 * asks only when the position is gone and he has not. "The last exit" is the position no longer being open: a partial
 * close leaves it open, and asks nothing.
 *
 * Level 2 — the phone and the Windows notification start there (D-407; the spec's "level 1 + phone" does not exist).
 * Once per position. Silent while automatic recording is switched off: the reminder is for the cards it wrote.
 * A position with no `#trade` in the journal — he deleted it, or it could not be written (R19) — is not asked about.
 */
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
      if (seen.has(deal.position_id) || open.has(subject) || trade === undefined || trade.has_reason || hasFired(fired, 'R17', subject, 0)) return []
      seen.add(deal.position_id)
      return [{
        rule: 'R17' as const, level: 2 as const, subject, step: 0,
        measured: { symbol: deal.symbol, local_minute: localMinuteOf(trade.opened_broker_time_unix, facts.brokerOffsetMinutes, facts.localOffsetMinutes) },
      }]
    })
  },
}
