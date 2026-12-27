import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { BackupSchema } from '../../shared/schemas/backup.ts'
import { makeAccount, makeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'

/**
 * **Every uniqueness rule in the schema is pre-flighted by the backup validator — checked against the
 * schema itself, not against a list somebody remembered to update.**
 *
 * `backup.ts`'s header makes a promise: *nothing is touched until validation passes*. The restore copies
 * image files **before** it opens the transaction that inserts rows, so a collision first noticed by
 * SQLite arrives after the disk has been written, as a raw `UNIQUE constraint failed` rather than a
 * sentence. A previous `data-integrity-reviewer` pass found that promise was true of the referential
 * rules and false of the uniqueness ones, and added the duplicate-id loop.
 *
 * **Day 18 showed the list drifting again**: `idx_cards_ticket` was added with no pre-flight, and
 * nothing said so. A hand-maintained list of "indexes we check" is a claim that has to be kept in step
 * with the schema by hand — which is the class this project keeps paying for.
 *
 * So this test reads the unique indexes **out of the migrated database** and requires each to be
 * accounted for here, with a reason. The next one added without a pre-flight fails at that moment,
 * naming itself, rather than at a restore months later.
 *
 * ## The structural alternative, recorded and deliberately not built (owner's ruling, day 18)
 *
 * Every pre-flight here re-implements a rule the database already knows, in a second language, and this
 * test only proves that *something* was written for each index — not that it says the same thing. The
 * version with no such gap is a restore that **dry-runs into a scratch database first**: apply the
 * migrations to an empty file, insert the backup's rows, and let SQLite itself be the validator. Then
 * every constraint is checked by the thing that owns it, and this list disappears.
 *
 * It is not built today because it is a different shape of work — a second connection, a temporary
 * file, and a decision about what to do when the dry run passes and the real one does not.
 *
 * **Gate: the day a unique index arrives whose pre-flight cannot be written in the shape above.** A
 * partial index over an expression, or one spanning tables, would be that day.
 */

let temp: TempDb

beforeEach(() => {
  temp = makeTempDb()
})

afterEach(() => {
  temp.cleanup()
})

/**
 * Every unique index the schema has, and how the validator covers it.
 *
 * `sqlite_autoindex_*` are the ones SQLite creates for `PRIMARY KEY` and `UNIQUE` columns — the id
 * collisions the duplicate-id loop catches. The named ones are ours.
 */
const COVERED: Record<string, string> = {
  sqlite_autoindex_accounts_1: 'accounts.id — the duplicate-id loop',
  sqlite_autoindex_cards_1: 'cards.id — the duplicate-id loop',
  sqlite_autoindex_card_images_1: 'card_images.id — the duplicate-id loop',
  sqlite_autoindex_instruments_1: 'instruments.symbol — instruments are not in a backup (they are seeded)',
  sqlite_autoindex_schema_migrations_1: 'schema_migrations is not in a backup',
  idx_cards_ticket: 'two live cards on one (account, kind, ticket) — the ticket loop (D-235)',
  idx_accounts_mt5: 'two accounts on one MetaTrader login — the binding loop (D-244)',
  idx_cards_day_tack: 'two live cards on one place of an account’s day — the place loop (backup-unique.ts, DAY-PIN-1, D-1117)',
  idx_cards_ref: 'one reference id on two cards — the ref loop (backup-unique.ts, NOTE-1B, D-975)',
  // 0015 (23B-3, D-346). The clock measurements have a writer and are in `journal.json` (D-351), pre-flighted by their
  // key loop. `plan_closures` is written since 23B-5 and its keys are pre-flighted by `closureIssues` (D-359);
  // the instrument history stays outside a backup, as `instruments` does.
  sqlite_autoindex_plan_closures_1: 'plan_closures.id — the closure loop, one id once (backup-closures.ts, D-359)',
  sqlite_autoindex_plan_closures_2: 'plan_closures.card_id, one closure per plan — the closure loop (backup-closures.ts, D-359)',
  sqlite_autoindex_broker_clock_offsets_1: 'one row per (account, broker day, offset) — the measurement key loop (D-351)',
  sqlite_autoindex_instrument_confirmation_history_1: 'instrument history is not in a backup, as instruments are not',
  // 0018 (5L-A). Both tables are in `journal.json`, pre-flighted by `guardIssues` (backup-guard.ts).
  sqlite_autoindex_account_guard_settings_1: 'one settings row per account — the guard loop',
  sqlite_autoindex_alert_events_1: 'alert_events.id — the guard loop, one id once',
  sqlite_autoindex_alert_events_2: 'one alert per (account, broker day, rule, subject, step) — the guard loop',
  // 0019 (5L-A-2). In `journal.json`, pre-flighted by the same `guardIssues`.
  sqlite_autoindex_alert_pushes_1: 'alert_pushes.alert_id, one push per alert — the guard loop',
  // 0072 (D-1008). In `journal.json`, pre-flighted by the same `guardIssues`.
  sqlite_autoindex_alert_voids_1: 'alert_voids.alert_id, one void per alert — the guard loop',
  // 0021 (5L-B2). Both in `journal.json`, pre-flighted by `pyramidFactIssues` (backup-guard.ts).
  sqlite_autoindex_pyramid_legs_1: 'one leg per (account, position) — the pyramid-facts loop',
  sqlite_autoindex_profit_lock_days_1: 'one lock day per (account, broker day) — the pyramid-facts loop',
  // 0022 (5L-B). In `journal.json`, pre-flighted by the same `pyramidFactIssues`.
  sqlite_autoindex_deleted_card_tickets_1: 'one destroyed ticket per (account, kind, ticket) — the pyramid-facts loop',
  // 0029 (SET-1). Both lists are in `journal.json`, pre-flighted by `settingsIssues` (settings-before-0029.ts).
  sqlite_autoindex_setups_1: 'setups.id — the settings loop, one id once',
  idx_setups_name_version: 'one setup per (name, version), whatever its capitals — the settings loop',
  sqlite_autoindex_setup_checklist_items_1: 'one item id per setup — `SetupSchema` itself: a checklist is an array on its setup, each id once',
  sqlite_autoindex_setup_checklist_items_2: 'one item per place in a setup — a place is an index of that array, so two items cannot share one',
  sqlite_autoindex_ai_sources_1: 'ai_sources.id — the settings loop, one id once',
  sqlite_autoindex_ai_sources_2: 'one source per name, whatever its capitals — the settings loop',
  // 0031 (DAY-REVIEW-1). Both tables are in `journal.json`, pre-flighted by `reviewIssues` (backup-reviews.ts).
  sqlite_autoindex_day_reviews_1: 'day_reviews.id — the review loop, one id once',
  sqlite_autoindex_day_reviews_2: 'one review per (account, day) — the review loop',
  sqlite_autoindex_day_review_snapshots_1: 'day_review_snapshots.id — the review loop, one id once',
  // 0032 (5L-D). All three tables are in `journal.json`, pre-flighted by `liveExtraIssues` (backup-guard.ts).
  sqlite_autoindex_price_alerts_1: 'price_alerts.id — the 0032 loop, one id once',
  sqlite_autoindex_news_ignores_1: 'one mark per (account, release) — the 0032 loop',
  sqlite_autoindex_telegram_sends_1: 'telegram_sends.alert_id, one send per alert — the 0032 loop',
  // 0033 (CTX-1). In `journal.json`, pre-flighted by `contextIssues` (backup-reviews.ts); a day's several calls are its design.
  sqlite_autoindex_day_contexts_1: 'day_contexts.id — the context loop, one id once',
  // 0034 (STOP-HIST-1). In `journal.json`, pre-flighted by `levelMoveIssues` (backup-reviews.ts).
  sqlite_autoindex_position_level_moves_1: 'position_level_moves.id — the move loop, one id once',
  // 0035 (FIELD-1C). All four tables are in `journal.json`, pre-flighted by `hygieneIssues` (backup-hygiene.ts);
  // `telegram_prefs` keys on `INTEGER PRIMARY KEY` — the rowid, no index — and its one row is checked there too.
  sqlite_autoindex_reminders_1: 'reminders.id — the 0035 loop, one id once',
  uq_reminder_open_per_card: 'one open reminder per card — the 0035 loop, keyed on a card for every one not done',
  sqlite_autoindex_telegram_skips_1: 'telegram_skips.alert_id, one skip per alert — the 0035 loop',
  sqlite_autoindex_telegram_mutes_today_1: 'one mute per (account, broker day, rule, subject) — the 0035 loop',
  uq_level_move: 'one row per (account, position, stamp, kind, level), a NULL level one value — the move loop',
  // 0036 (FIELD-1D). Both tables are in `journal.json`, pre-flighted by `tagIssues` (backup-tags.ts).
  sqlite_autoindex_tags_1: 'tags.id — the tag loop, one id once',
  uq_tags_account_name: 'one tag per (account, name), whatever its capitals — the tag loop, by foldTagName',
  sqlite_autoindex_card_tags_1: 'one row per (card, tag) — the tag loop',
  // 0037 (FIELD-1E). In `journal.json`, pre-flighted by `revisionIssues` (backup-revisions.ts); `id` is the rowid, no index.
  uq_card_revisions_card_seq: 'one revision per (card, seq) — the revision loop',
  // 0092 (SETUP-BULK-1). A partial index: the rows of a bulk change of plays, and its undo.
  uq_card_revisions_card_batch_role: 'one CHANGE and one UNDO per (card, batch) — the revision loop, over the batches',
  // 0038 (FIELD-1F). In `journal.json`, pre-flighted by `moodIssues` (backup-day-calls.ts); a day's several moods are its design.
  sqlite_autoindex_day_moods_1: 'day_moods.id — the mood loop, one id once',
  // 0039 (FIELD-3). In `journal.json`, pre-flighted by `sessionNoteIssues` (backup-session-notes.ts).
  sqlite_autoindex_session_notes_1: 'session_notes.session, one note per session — the session-note loop',
  // 0043 (GREEN-3). In `journal.json`, pre-flighted by `dayEndIssues` (backup-day-calls.ts).
  sqlite_autoindex_day_ends_1: 'day_ends.id — the day-end loop, one id once',
  sqlite_autoindex_day_ends_2: 'one end per (account, broker day) — the day-end loop',
  // 0044 (EXEC-1, PLAN-SWEEP). In `journal.json`, pre-flighted by `executorIssues` (backup-executor.ts).
  sqlite_autoindex_executor_orders_1: 'executor_orders.id — the ledger loop, one id once',
  sqlite_autoindex_plan_sweeps_1: 'one decision per (plan, broker day) — the sweep loop',
  // 0078 (UX-11A2). In `journal.json`, pre-flighted by `executorIssues` (backup-executor.ts).
  uq_executor_orders_replaces: 'one order replaces another at most once, an earlier one of its plan — the ledger loop',
  // 0096 (PLAN-PARTS-2). Pre-flighted by `partIssues` (backup-executor.ts).
  uq_executor_orders_part_of: 'one second half per first half, of its own plan — the ledger loop',
  sqlite_autoindex_plan_hand_holds_1: 'plan_hand_holds.card_id — one hold per plan, the hand-hold loop',
  // 0081 (UX-11 item 3). In `journal.json` beside the holds, pre-flighted by `executorIssues` (backup-executor.ts).
  sqlite_autoindex_plan_chart_lines_1: 'plan_chart_lines.card_id — one row of lines per plan, the chart-lines loop',
  // 0047 (WAIT-1). In `journal.json`, pre-flighted by `waitTaskIssues` (backup-wait-tasks.ts); a task's reminder with it.
  sqlite_autoindex_wait_tasks_1: 'wait_tasks.id — the waiting-list loop, one id once',
  uq_wait_task_doing: 'at most one task under way — the waiting-list loop, counting DOING',
  uq_reminder_open_per_wait_task: 'one open reminder per waiting-list task — the waiting-list loop, keyed on its task',
  // 0048 (AI-1A). In `journal.json`, pre-flighted by `aiThreadIssues` (backup-ai-threads.ts).
  sqlite_autoindex_ai_threads_1: 'ai_threads.id — the conversation loop, one id once',
  sqlite_autoindex_ai_threads_2: 'one conversation per (account, broker day) — the conversation loop',
  sqlite_autoindex_ai_messages_1: 'ai_messages.id — the message loop, one id once',
  sqlite_autoindex_ai_messages_2: 'one message per (conversation, seq) — the message loop',
  // 0052 (SIG-A). Both tables are in `journal.json`, pre-flighted by `signalIssues` (backup-signals.ts).
  sqlite_autoindex_signals_1: 'signals.id — the signal loop, one id once',
  sqlite_autoindex_signals_2: 'one signal per (account, symbol, signal_time) — the signal loop',
  sqlite_autoindex_context_proposals_1: 'context_proposals.id — the proposal loop, one id once',
  sqlite_autoindex_context_proposals_2: 'one proposal per (account, broker day) — the proposal loop',
  // 0053 (SIG-A engine). Both tables are in `journal.json`, pre-flighted by `sigaEngineIssues` (backup-siga-engine.ts).
  sqlite_autoindex_plan_condition_events_1: 'plan_condition_events.id — the rule loop, one id once',
  sqlite_autoindex_plan_condition_events_2: 'one rule per (plan, condition) — the rule loop',
  sqlite_autoindex_ai_quality_labels_1: 'ai_quality_labels.id — the label loop, one id once',
  sqlite_autoindex_ai_quality_labels_2: 'one label per signal — the label loop',
  sqlite_autoindex_ai_quality_labels_3: 'one label per plan — the label loop',
  // 0054 (BRK-1). In `journal.json`, pre-flighted by `breakoutIssues` (backup-brk1.ts).
  sqlite_autoindex_breakout_snapshots_1: 'breakout_snapshots.card_id — one snapshot per card, the snapshot loop',
  // 0055 (SIM-4). In `journal.json`, pre-flighted by `sim4Issues` (backup-sim4.ts).
  sqlite_autoindex_sim_players_1: 'sim_players.account_id — one marker per twin, the twin loop',
  sqlite_autoindex_sim_players_2: 'sim_players.of_account_id — one twin per account, the twin loop',
  sqlite_autoindex_mechanical_plays_1: 'mechanical_plays.id — the play loop, one id once',
  sqlite_autoindex_mechanical_plays_2: 'one play per (twin, signal, side) — the play loop',
  // 0056 (SIG-C). Both tables are in `journal.json`, pre-flighted by `sigcIssues` (backup-sigc.ts).
  sqlite_autoindex_edge_health_1: 'edge_health.id — the run loop, one id once',
  sqlite_autoindex_edge_health_2: 'one run per (account, symbol, period_to) — the run loop',
  sqlite_autoindex_signal_reconciliations_1: 'signal_reconciliations.signal_id — one per signal, the reconciliation loop',
  sqlite_autoindex_signal_reconciliations_2: 'signal_reconciliations.trade_card_id — one per trade, the reconciliation loop',
  sqlite_autoindex_signal_plans_1: 'signal_plans.signal_id — one plan per signal, `sigcIssues` (0080)',
  sqlite_autoindex_signal_plans_2: 'signal_plans.card_id — one signal per plan, `sigcIssues` (0080)',
  // 0063 (SIG-C-SHADOW). In `journal.json`, pre-flighted by `sigcIssues` (backup-sigc.ts).
  sqlite_autoindex_signal_shadow_outcomes_1: 'signal_shadow_outcomes.signal_id — one outcome per signal, the shadow-outcome loop',
  // 0059 (MENTOR-1A). Both tables are in `journal.json`, pre-flighted by `lessonIssues` (backup-lessons.ts).
  sqlite_autoindex_lessons_1: 'lessons.id — the lesson loop, one id once',
  sqlite_autoindex_lesson_impressions_1: 'lesson_impressions.id — the impression loop, one id once',
  // 0082 (TAG-2). In `journal.json`, pre-flighted by `lessonIssues` (backup-lessons.ts).
  sqlite_autoindex_lesson_tags_1: 'one tag per (lesson, tag) — the lesson-tag loop',
  // 0060 (SMB7-B). In `journal.json`, pre-flighted by `contextAnswerIssues` (backup-smb7b.ts).
  sqlite_autoindex_trade_context_answers_1: 'trade_context_answers.card_id — one set of answers per trade, the answers loop',
  // 0076 (HOUG-1). In `journal.json`, pre-flighted by `entryTriggerIssues` (backup-houg1.ts).
  sqlite_autoindex_entry_triggers_1: 'entry_triggers.card_id — one answer per position, the trigger loop',
  // 0061 (PREP-1). Both tables are in `journal.json`, pre-flighted by `prep1Issues` (backup-prep1.ts).
  sqlite_autoindex_prep_runs_1: 'prep_runs.id — the prep loop, one id once',
  sqlite_autoindex_prep_runs_2: 'one prep per (account, broker day, symbol) — the prep loop',
  sqlite_autoindex_prep_levels_1: 'one level per (run, kind) — the prep loop',
  // 0062 (SMB7-C). In `journal.json`, pre-flighted by `smb7cIssues` (backup-smb7c.ts).
  sqlite_autoindex_day_routines_1: 'one routine per (account, broker day) — the routine loop',
  // 0064 (WATCH-1). In `journal.json`, pre-flighted by `sigcIssues` (backup-sigc.ts).
  sqlite_autoindex_day_watch_1: 'one watch per (account, broker day) — the watched-days loop',
  // 0088 (PAUSE-1). In `journal.json`, pre-flighted by `pauseIssues` (backup-day-pauses.ts); its overlap trigger likewise.
  sqlite_autoindex_day_pauses_1: 'day_pauses.id — the pause loop, one id once',
  // 0089 (CHART-1). In `journal.json`, pre-flighted by `chartLevelIssues` (backup-chart-levels.ts).
  sqlite_autoindex_chart_levels_1: 'chart_levels.id — the chart-level loop, one id once',
  // 0093 (SCAN-1). In `journal.json`, pre-flighted by `scanIssues` (backup-scan.ts).
  sqlite_autoindex_scan_accounts_1: 'scan_accounts.account_id, one switch per account — the scan loop',
  // 0098 (SCAN-2). In `journal.json`, pre-flighted by `planDoorIssues` (backup-plan-doors.ts), which `scanIssues` calls.
  sqlite_autoindex_plan_door_accounts_1: 'plan_door_accounts.account_id, one row per account — the doors loop',
  sqlite_autoindex_outside_cards_1: 'outside_cards.card_id, one record per card — the outside loop',
  sqlite_autoindex_plan_inbox_1: 'plan_inbox.file_name, one row per file — the inbox loop',
  uq_plan_inbox_block: 'one offered row per (account, block) — the inbox loop',
}

function uniqueIndexes(): string[] {
  return (
    temp.db
      .prepare(
        `SELECT name FROM sqlite_master
          WHERE type = 'index'
            AND (name LIKE 'sqlite_autoindex%' OR sql LIKE '%UNIQUE%')
          ORDER BY name`,
      )
      .all() as { name: string }[]
  ).map((row) => row.name)
}

describe('the backup validator against the schema it has to hold', () => {
  it('accounts for every unique index in the migrated database', () => {
    const found = uniqueIndexes()

    // A walk that found nothing would pass everything (§7's banner).
    expect(found.length).toBeGreaterThan(3)

    const unaccounted = found.filter((name) => !(name in COVERED))
    expect(
      unaccounted,
      'a unique index with no entry above — pre-flight it in backup.ts, or record here why a backup cannot violate it',
    ).toEqual([])
  })

  /** And the reverse: an entry left behind after its index is gone is a claim about nothing. */
  it('has no entry for an index that no longer exists', () => {
    const found = new Set(uniqueIndexes())
    expect(Object.keys(COVERED).filter((name) => !found.has(name))).toEqual([])
  })
})

describe('the ticket pre-flight refuses a damaged backup before anything is touched', () => {
  const account = makeAccount()
  const TICKET = 'ORDER:375371967'

  const ENVELOPE = { format_version: 1, created_at: '2026-09-18T08:00:00+03:30' } as const
  const backupOf = (cards: unknown[]) => ({ ...ENVELOPE, accounts: [account], cards, card_images: [] })

  it('refuses one reference id on two cards — the bin’s too — naming both (NOTE-1B, D-975)', () => {
    const first = makeCard(account.id, { kind: 'NOTE', timeframe: null })
    const second = makeCard(account.id, { kind: 'NOTE', timeframe: null, ref: first.ref, deleted_at: '2026-09-10T08:00:00+03:30' })
    const parsed = BackupSchema.safeParse(backupOf([first, second]))
    expect(parsed.success).toBe(false)
    expect(parsed.success === false && parsed.error.issues.map((issue) => issue.message).join(' ')).toContain(`${String(first.ref)} names two cards (${first.id} and ${second.id})`)
    expect(BackupSchema.safeParse(backupOf([first, makeCard(account.id, { kind: 'NOTE', timeframe: null })])).success).toBe(true)
  })

  it('refuses two live cards on one (account, kind, ticket), naming both', () => {
    const parsed = BackupSchema.safeParse(
      backupOf([
        makeCard(account.id, { kind: 'PLAN', symbol: 'XAUUSD', mt5_ticket: TICKET }),
        makeCard(account.id, { kind: 'PLAN', symbol: 'XAUUSD', mt5_ticket: TICKET }),
      ]),
    )

    expect(parsed.success).toBe(false)
    expect(parsed.success === false && parsed.error.issues.map((issue) => issue.message).join(' ')).toMatch(
      /ORDER:375371967 is on two live PLAN cards in one account/,
    )
  })

  /**
   * **The legal journal, which must still restore.** A plan he deleted and a plan filled from the same
   * order afterwards — D-229 permits it, the index permits it (partial on `deleted_at IS NULL`), and
   * refusing it here would be the defect that made a valid backup unrestorable earlier the same day.
   */
  it('accepts a deleted card and a live card on one ticket', () => {
    const parsed = BackupSchema.safeParse(
      backupOf([
        makeCard(account.id, { kind: 'PLAN', symbol: 'XAUUSD', mt5_ticket: TICKET, deleted_at: '2026-09-18T10:00:00+03:30' }),
        makeCard(account.id, { kind: 'PLAN', symbol: 'XAUUSD', mt5_ticket: TICKET }),
      ]),
    )

    expect(parsed.success, parsed.success ? '' : JSON.stringify(parsed.error.issues)).toBe(true)
  })

  it('refuses two journal accounts bound to one MetaTrader login, naming both', () => {
    const other = makeAccount({ name: 'Live', mt5_account_number: 53_080_421 })
    const parsed = BackupSchema.safeParse({
      ...ENVELOPE,
      accounts: [{ ...account, mt5_account_number: 53_080_421 }, other],
      cards: [],
      card_images: [],
    })

    expect(parsed.success).toBe(false)
    expect(parsed.success === false && parsed.error.issues.map((issue) => issue.message).join(' ')).toMatch(
      /MetaTrader account 53080421 is on two journal accounts/,
    )
  })

  /** Two accounts may hold one ticket: two brokers can issue the same number (D-235). */
  it('accepts one ticket in two accounts', () => {
    const other = makeAccount({ name: 'Live' })
    const parsed = BackupSchema.safeParse({
      ...ENVELOPE,
      accounts: [account, other],
      cards: [
        makeCard(account.id, { kind: 'PLAN', symbol: 'XAUUSD', mt5_ticket: TICKET }),
        makeCard(other.id, { kind: 'PLAN', symbol: 'XAUUSD', mt5_ticket: TICKET }),
      ],
      card_images: [],
    })

    expect(parsed.success, parsed.success ? '' : JSON.stringify(parsed.error.issues)).toBe(true)
  })
})
