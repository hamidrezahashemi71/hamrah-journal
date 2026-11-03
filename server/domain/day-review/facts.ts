import { newsOf } from '../../../shared/news/news-days.ts'
import { DAY_FACTS_VERSION, type DayFacts, type StoredDayFacts } from '../../../shared/schemas/day-review.ts'
import { dayEndFact, exitFacts, missedFacts } from './day-close.ts'
import { entryFacts } from './entry.ts'
import { entrySourceFacts, sweepFacts } from './exec-facts.ts'
import type { DayReviewInput } from './input.ts'
import { planFacts } from './plans.ts'
import { processFacts, timeFacts } from './process.ts'
import { ceilingFacts, propFacts, riskFacts } from './risk.ts'
import { surviveFact } from './survive.ts'
import { tradeFacts } from './trades.ts'

/**
 * **A day's computed facts** (DAY-REVIEW-1, D-541) — deterministic, no AI, and the same function for the preview he
 * sees before saving, the snapshot that is frozen when he saves, and the comparison that later says the day has
 * changed since. One builder, so the three cannot disagree.
 */
export function dayFacts(input: DayReviewInput): DayFacts {
  const trades = tradeFacts(input)
  const plans = planFacts(input)
  return {
    facts_version: DAY_FACTS_VERSION,
    day: input.day,
    trades,
    process: processFacts(trades.rows),
    risk: riskFacts(input),
    plans,
    time: timeFacts(trades.rows, input.settings),
    // CTX-1 (D-562): every call of the day in the order made, and the one it ended on — what the review froze.
    context: { changes: input.contexts.map(({ context, set_at, note }) => ({ context, set_at, note })), final: input.contexts.at(-1)?.context ?? null },
    // WRAP-2 (D-566): the releases that made it a news day, at his time — a release he set aside is not one of them.
    news: input.news.state === 'unknown' ? { state: 'unknown' } : { state: 'known', events: newsOf(input.news).map(({ name, currency, at }) => ({ name, currency, at })) },
    // FIELD-1F (D-617): every mood of the day in the order set — his own record, compared as the context is.
    mood: { changes: input.moods.map(({ mood, at, note }) => ({ mood, at, note })) },
    // PROP-1 (D-648): the prop limits in force that day, as its alerts logged them — never the settings as they are now.
    prop: propFacts(input),
    // PROP-2 (D-676): the firm's own ceilings that day, as its alerts logged them — never recomputed, no equity is kept.
    ceiling: ceilingFacts(input),
    // GREEN-1 (D-658): plan age, the gap since a loss and his mood at entry, counted — the cards' own stamps.
    entry: entryFacts(input),
    // GREEN-3 (D-688): the setups he missed and what they would have done, the exits by why, and how the day ended.
    missed: missedFacts(input, plans.rows),
    exits: exitFacts(input),
    day_end: dayEndFact(input),
    // EXEC-1 (D-710): «ورود از پلن: n از m · دستی: k», and what the next morning's sweep decided of the day's plans.
    entries: entrySourceFacts(input),
    sweep: sweepFacts(input),
    // SURVIVE-1 (D-780): «فردا» at each entry as the guard froze it, and «قوانین» as Settings stood at the review.
    survive: surviveFact(input),
    // WAIT-1 (D-790): the waiting-list tasks done that day, and their minutes — null when not read.
    waiting: input.waiting === undefined ? null : { done_n: input.waiting.done_n, minutes: input.waiting.minutes },
    // MENTOR-1B: «نکته‌های امروز» — the day's tips as shown and answered; null when not read. Never an edit (below).
    tips: input.tips === undefined ? null : input.tips.map(({ text_fa, mentor, reason, slot, shown_at, response }) => ({ text_fa, mentor, reason, slot, shown_at, response })),
  }
}

/**
 * **Whether the day has changed since a snapshot was taken**: the facts as stored against the facts as they compute
 * now. Not `updated_at` — the sync's blank-fills move that without changing anything he reviewed — and not a list of
 * what changed: the review says «تغییر بعد از مرور» and offers the snapshot again.
 *
 * **Left out of the comparison, because neither is an edit of the day** (`data-integrity-reviewer`):
 * - a source's `name` — renaming an AI in Settings renames it everywhere; the source is the same one, by its id;
 * - `time` and each trade's `in_window` — they are judged against his allowed hours as set NOW, so changing the hours
 *   today would mark every reviewed day as changed, and a snapshot taken again would freeze old trades against hours
 *   that were not in force. The snapshot keeps the hours it was taken under.
 * - `news` (WRAP-2) — the calendar is MetaTrader's, not his: it rolls out of the recorder's range after five weeks and
 *   is unknown while the recorder is off, and neither is an edit of the day.
 * - each trade's `moves` (STOP-HIST-1) — the recorder's lines of a stop he moved, kept as the live guard reads them and
 *   by the owner's backfill: one arriving after the review is MetaTrader's record reaching the journal, not his edit.
 * - `rule_findings` (SURVIVE-1) — his Settings as they are now, not his day, exactly as `time` is.
 * - `tips` (MENTOR-1B) — what the journal showed him and what he answered: a tip shown or answered after the review,
 *   GREEN_DAY_CLOSE's among them, is not an edit of the day he reviewed.
 */
export function factsDiffer(stored: StoredDayFacts, now: DayFacts): boolean {
  if (stored.facts_version === DAY_FACTS_VERSION) return canonical(stored) !== canonical(now)
  // v13's `tips` (MENTOR-1B) is never compared (NOT_AN_EDIT), so a v12 snapshot is v13 without it.
  if (stored.facts_version === 12) return canonical(stored) !== canonical({ ...now, facts_version: 12 })
  // v12's `waiting` (WAIT-1) no older snapshot held: read away — a task done later does not mark an older review changed.
  if (stored.facts_version === 11) return canonical(stored) !== canonical({ ...now, facts_version: 11, waiting: undefined })
  // v11's `survive` (SURVIVE-1) no older snapshot held: read away — a leg state is frozen, but an older review never saw it.
  if (stored.facts_version === 10) return canonical(stored) !== canonical({ ...now, facts_version: 10, survive: undefined, waiting: undefined })
  // v10's `entries` and `sweep` (EXEC-1) no older snapshot held: read away — a plan swept the next morning does not mark
  // the review of its day changed, nor does a fill the ledger learns of later.
  if (stored.facts_version === 9) return canonical(stored) !== canonical({ ...now, facts_version: 9, entries: undefined, sweep: undefined, survive: undefined, waiting: undefined })
  // An older snapshot is compared with what its version held — so a new version alone never marks every reviewed day
  // as changed. Every older version is read against `now` as v8 held it (GREEN-3): no missed setups, exits or day end,
  // and a plan he has marked missed since reads `open`, as it did then.
  const v8 = asV8(now)
  // A snapshot of an older version is compared with what that version held (CTX-1): a v1 snapshot has no context, and
  // the facts now are read as v1 for it — so a new version alone never marks every reviewed day as changed.
  // v6's `prop` (PROP-1) no older snapshot held: read away for each of them, as v5's `mood` is for v1 to v4.
  // v7's `entry` (GREEN-1) likewise for v1 to v6 — a mood or a plan dated since does not mark an older review changed.
  // v8's `ceiling` (PROP-2) likewise for v1 to v7 — ceilings set since do not mark an older review changed.
  if (stored.facts_version === 1) {
    return canonical(stored) !== canonical({ ...v8, facts_version: 1, context: undefined, mood: undefined, prop: undefined, entry: undefined, ceiling: undefined }) // JSON drops the undefined keys
  }
  // v2 to v4: what they hold that v4 adds — `news`, each trade's `moves` — is not an edit, below; and v5's `mood` they never
  // held, so it is read away for them (FIELD-1F) — a mood set after an older snapshot does not mark that review changed.
  if (stored.facts_version < 5) return canonical(stored) !== canonical({ ...v8, facts_version: stored.facts_version, mood: undefined, prop: undefined, entry: undefined, ceiling: undefined })
  if (stored.facts_version < 6) return canonical(stored) !== canonical({ ...v8, facts_version: stored.facts_version, prop: undefined, entry: undefined, ceiling: undefined })
  if (stored.facts_version < 7) return canonical(stored) !== canonical({ ...v8, facts_version: stored.facts_version, entry: undefined, ceiling: undefined })
  if (stored.facts_version < 8) return canonical(stored) !== canonical({ ...v8, facts_version: stored.facts_version, ceiling: undefined })
  return canonical(stored) !== canonical(v8)
}

/**
 * The facts now as v8 held them: v9's three blocks read away, and the plans as v8 counted them — a missed plan `open`
 * (D-688). A plan marked missed after an older review therefore does not mark it changed; the mark is GREEN-3's, and
 * the older snapshot never had a word for it.
 */
function asV8(now: DayFacts): Readonly<Record<string, unknown>> {
  const { missed_n: missed, ...plans } = now.plans
  return {
    ...now,
    facts_version: 8,
    plans: { ...plans, open_n: plans.open_n + missed, rows: plans.rows.map((row) => (row.state === 'missed' ? { ...row, state: 'open' } : row)) },
    missed: undefined,
    exits: undefined,
    day_end: undefined,
    entries: undefined, // v10
    sweep: undefined,
    survive: undefined, // v11
    waiting: undefined, // v12
    tips: undefined, // v13
  }
}

const NOT_AN_EDIT: ReadonlySet<string> = new Set(['name', 'time', 'in_window', 'news', 'moves', 'rule_findings', 'tips'])

/** JSON with every object's keys in one order, so two equal facts are one string whatever order they were built in. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (key, inner: unknown) =>
    NOT_AN_EDIT.has(key) ? undefined : inner !== null && typeof inner === 'object' && !Array.isArray(inner)
      ? Object.fromEntries(Object.entries(inner).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : inner,
  )
}
