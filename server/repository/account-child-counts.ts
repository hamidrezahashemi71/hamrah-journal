import { LIVE_STATUSES } from '../../shared/schemas/executor-order.ts'
import type { Db } from '../db/connection.ts'

/** What an account holds of his own, counted for its delete confirmation (rule 6). */
export interface AccountChildCounts { cards: number; images: number; reviews: number; price_alerts: number; contexts: number; reminders: number; tags: number; revisions: number; moods: number; day_ends: number; pauses: number; chart_levels: number; executor_orders: number; settlements: number; live_orders: number; wait_tasks: number; ai_days: number; lessons: number; routines: number; tagged_lessons: number }

/**
 * What a delete confirmation must be able to state truthfully (SPEC.md §5).
 *
 * **Not counted, on purpose** (D-351; D-390 for 0018's two): the clock's measurements, a plan's closure, the live guard's
 * thresholds and its fired alerts go with the account by cascade too — and, since 0027, its instrument definitions and their
 * history (D-491, D-494), and since 0034 the recorder's stop and target moves (STOP-HIST-1, D-571). None is something he wrote: each is a reading of the broker, part of a card already counted,
 * or a setting of the account itself. Rule 6 counts what he would lose of his own — so his daily reviews are counted (0031),
 * his price alerts (0032) and the days he gave a context (0033), counted in days — a day changed twice is one day (§63 Q4) — never the releases he set aside («نادیده»), a calendar mark.
 * Since 0035 the reminders on his notes, done ones too (FIELD-1C) — never a Telegram skip or a day's mute: the guard's doing.
 * Since 0036 his tags, archived ones too (FIELD-1D, plan dialog Q4) — never a card's tag: a label on a card already counted.
 * Since 0037 the cards' edit history, counted in saves after the creation (FIELD-1E, his brief) — revision 0 is the card.
 * Since 0038 his moods, every one he set (FIELD-1F, plan dialog Q7) — each is a line he wrote, not a day's state.
 * Since 0043 the days he ended with «پایان روز» (GREEN-3 D) — each is a decision he wrote down, with its reason.
 * Since 0044 the orders he sent from a plan (EXEC-1), and of them the live ones by themselves: an order still waiting in
 * MetaTrader is not removed by deleting the account, so the dialog says so before he confirms. Never a sweep row
 * (PLAN-SWEEP): it only says who decided a withdrawal or a mark on a plan already counted.
 * Since 0047 an account's own waiting-list tasks (WAIT-1) — never the journal's, which belong to no account and stay —
 * and their reminders among the reminders: they go with the tasks.
 * Since 0048 the days he talked with Claude in «گفت‌وگو» (AI-1A), counted in days as the contexts are — a day's thread
 * is one conversation, whatever its length.
 * Never SIG-C's weekly runs or its reconciliations (0056), nor its shadow outcomes (0063, SIG-C-SHADOW): the journal's
 * readings of MetaTrader's bars beside a card or a signal already there, written by the weekly pass, not by him — they
 * go with the account by cascade. Nor its days watched (0064, WATCH-1): the pass's note that it was looking, written
 * by the pass and the clock's reads, never by him — they go by cascade too. Nor a plan's link to the shadow signal it
 * was made from (0080, UX-11 item 29): part of a plan already counted — as a hand hold (0078) is, and which of a plan's
 * lines the chart draws (0081, UX-11 item 3).
 * Since 0059 an account's own lessons (MENTOR-1A) — never the journal's, which belong to no account and stay. Never a
 * lesson's impressions: a log of what the journal showed on the account, not something he wrote (as SIG-C's rows).
 * Never PREP-1's runs or their levels (0061): the indicator's readings of the bars, which his MetaTrader folder can give
 * again, beside a card already counted — they go with the account by cascade (D-938).
 * Since 0062 the days of his «آیین پیش‌بازار» (SMB7-C) — each row a day he pressed «تأیید پرپ», wrote his No-Trade line or
 * finished the routine: his own, counted in days. The No-Trade note itself is a card, counted with the cards.
 * Since 0082 the lessons that lose one of its tags (TAG-2, D-1084): the library is the journal's and stays, but a tag
 * goes with its account and comes off every lesson that carries it — the one thing the delete does to a lesson that
 * stays. Counted in lessons (two of its tags on one lesson are one), deleted lessons and archived tags too, as the cards
 * and the lessons are; never the account's own lessons, already counted in `lessons` (`IS NOT`, so a lesson of no
 * account is counted).
 * Since 0086 the decisions about orders MetaTrader answered unclearly (EXEC-SENT-1, D-1102) — his «در متاتریدر هست / نیست»
 * among them, each a word he gave: they go with their orders by cascade, so the dialog names them beside the ledger's.
 * Since 0088 his pauses of the trading day (PAUSE-1, D-1119) — day facts, gone only with their account (the table refuses a
 * lone delete), so the dialog names them beside the days he ended.
 * Since 0089 his chart levels (CHART-1, D-1127) — his typed words, gone only with their account; counted while not removed:
 * a level he removed is not one he would lose (scope-warden's binding condition, 2026-12-03). Unlike a card in the bin, which
 * is counted: a removed level comes back only by the panel's 15-s undo, never from a list — if a later item lists removed
 * levels to bring back, they are counted from then on (data-integrity-reviewer's note 3 on the diff).
 * Never an account's market-snapshot switch (0093, SCAN-1, D-1192): a setting of the account itself, as the guard's
 * thresholds — it goes with the account by cascade, and the files it wrote stay where they are.
 */
export function countAccountChildren(db: Db, id: string): AccountChildCounts {
  const counts: unknown = db
    .prepare(
      `SELECT (SELECT COUNT(*) FROM cards WHERE account_id = @id) AS cards,
              (SELECT COUNT(*) FROM card_images i JOIN cards c ON c.id = i.card_id WHERE c.account_id = @id) AS images,
              (SELECT COUNT(*) FROM day_reviews WHERE account_id = @id) AS reviews,
              (SELECT COUNT(*) FROM price_alerts WHERE account_id = @id) AS price_alerts,
              (SELECT COUNT(DISTINCT day) FROM day_contexts WHERE account_id = @id) AS contexts,
              (SELECT COUNT(*) FROM reminders r JOIN cards c ON c.id = r.card_id WHERE c.account_id = @id)
                + (SELECT COUNT(*) FROM reminders r JOIN wait_tasks w ON w.id = r.wait_task_id WHERE w.account_id = @id) AS reminders,
              (SELECT COUNT(*) FROM tags WHERE account_id = @id) AS tags,
              (SELECT COUNT(*) FROM card_revisions r JOIN cards c ON c.id = r.card_id WHERE c.account_id = @id AND r.seq > 0) AS revisions,
              (SELECT COUNT(*) FROM day_moods WHERE account_id = @id) AS moods,
              (SELECT COUNT(*) FROM day_ends WHERE account_id = @id) AS day_ends,
              (SELECT COUNT(*) FROM day_pauses WHERE account_id = @id) AS pauses,
              (SELECT COUNT(*) FROM chart_levels WHERE account_id = @id AND removed_at IS NULL) AS chart_levels,
              (SELECT COUNT(*) FROM executor_orders WHERE account_id = @id) AS executor_orders,
              (SELECT COUNT(*) FROM executor_settlements s JOIN executor_orders o ON o.id = s.order_id WHERE o.account_id = @id) AS settlements,
              (SELECT COUNT(*) FROM executor_orders WHERE account_id = @id AND status IN (${LIVE_STATUSES.map((status) => `'${status}'`).join(', ')})) AS live_orders,
              (SELECT COUNT(*) FROM wait_tasks WHERE account_id = @id) AS wait_tasks,
              (SELECT COUNT(*) FROM ai_threads WHERE account_id = @id) AS ai_days,
              (SELECT COUNT(*) FROM lessons WHERE account_id = @id) AS lessons,
              (SELECT COUNT(*) FROM day_routines WHERE account_id = @id) AS routines,
              (SELECT COUNT(DISTINCT lt.lesson_id) FROM lesson_tags lt JOIN tags t ON t.id = lt.tag_id JOIN lessons l ON l.id = lt.lesson_id
                WHERE t.account_id = @id AND l.account_id IS NOT @id) AS tagged_lessons`,
    )
    .get({ id })
  return counts as AccountChildCounts
}
