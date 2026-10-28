import type { Mood } from '../../../../../../shared/schemas/day-mood.ts'
import type { TradeStamps } from '../../../../../../shared/trade-stamps/stamps.ts'
import type en from './locale/en.ts'

/**
 * **A trade's stamps as the parts of one line** (GREEN-1, D-653): session · to the NY open · trade N · the streak
 * before it · plan age · since the last loss · mood · «از پلن» or «دستی» (EXEC-1) · «فردا: …» and «ستاپ خارج از فهرست»
 * (SURVIVE-1). Pure — the server worked every figure out; this only words them.
 *
 * **A part that does not exist is left out, never dashed** (owner's brief). The one absence that is said is «بدون پلن»:
 * no plan is itself the fact. A plan that could not be dated before the fill says nothing.
 */
type StampWords = typeof en

/** Between the parts, in both languages — punctuation, not words, as the review's own rows write it. */
export const STAMP_SEPARATOR = ' · '

export function stampParts(stamps: TradeStamps, words: StampWords, moodNames: Readonly<Record<Mood, string>>): string[] {
  const plan = stamps.has_plan ? (stamps.plan_age_min === null ? null : words.planAge(stamps.plan_age_min)) : words.noPlan
  const parts = [
    stamps.session === null ? null : words.session[stamps.session],
    stamps.minutes_to_ny_open === null ? null : words.toNyOpen(stamps.minutes_to_ny_open),
    stamps.trade_no === null ? null : words.tradeNo(stamps.trade_no),
    stamps.streak_before.length === 0 ? null : words.streak(stamps.streak_before.map((mark) => words.mark[mark]).join(words.markJoin)),
    plan,
    stamps.since_last_loss_min === null ? null : words.sinceLoss(stamps.since_last_loss_min),
    stamps.entry_mood === null ? null : words.mood(moodNames[stamps.entry_mood]),
    stamps.entry_source === null ? null : words.entrySource[stamps.entry_source],
    stamps.alive_tomorrow === null ? null : words.tomorrow[stamps.alive_tomorrow],
    stamps.setup_outside ? words.setupOutside : null,
  ]
  return parts.filter((part) => part !== null)
}
