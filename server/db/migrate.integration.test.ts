import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { migrate } from './migrate.ts'
import { MigrationRefused } from './migrate-policy.ts'
import { makeTempDb, migrationVersions, type TempDb } from '../test-support/temp-db.ts'

let temp: TempDb

beforeEach(() => {
  temp = makeTempDb()
})

afterEach(() => {
  temp.cleanup()
})

describe('the connection factory', () => {
  /**
   * The single most important pragma in this codebase. It is OFF by default in SQLite and it
   * is per connection, so every `ON DELETE CASCADE` in the DDL is only real if this is on.
   */
  it('has foreign keys ON — every cascade depends on it', () => {
    expect(temp.db.pragma('foreign_keys', { simple: true })).toBe(1)
  })

  it('is in WAL mode, so a hard kill mid-write does not corrupt the file', () => {
    expect(temp.db.pragma('journal_mode', { simple: true })).toBe('wal')
  })
})

describe('migrations', () => {
  /**
   * **Exact, and it must stay exact.** `instruments` joined the list in 0002, and the reason to
   * spell the names out rather than assert a subset is the rebuild: 0002 drops and recreates
   * `cards`, and a rebuild that left `cards_new` behind — or dropped a table it meant to keep —
   * would pass a `toContain` and be a wrong database.
   */
  it('created every table and no others', () => {
    const tables = temp.db
      .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name`)
      .all()
      .map((row) => (row as { name: string }).name)
      .filter((name) => !name.startsWith('sqlite_'))

    expect(tables).toEqual([
      'account_guard_settings', // 0018
      'accounts',
      'ai_messages', // 0048
      'ai_quality_labels', // 0053
      'ai_sources', // 0029
      'ai_threads', // 0048
      'alert_events', // 0018
      'alert_pushes', // 0019
      'alert_voids', // 0072
      'breakout_snapshots', // 0054
      'broker_clock_offsets', // 0015
      'card_images',
      'card_revisions', // 0037
      'card_tags', // 0036
      'cards',
      'chart_levels', // 0089
      'context_proposals', // 0052
      'day_contexts', // 0033
      'day_ends', // 0043
      'day_moods', // 0038
      'day_pauses', // 0088
      'day_review_snapshots', // 0031
      'day_reviews', // 0031
      'day_routines', // 0062
      'day_watch', // 0064
      'deleted_card_tickets', // 0022
      'edge_health', // 0056
      'entry_triggers', // 0076
      'executor_orders', // 0044
      'executor_settlements', // 0086
      'instrument_confirmation_history', // 0015
      'instruments',
      'lesson_impressions', // 0059
      'lesson_tags', // 0082
      'lessons', // 0059
      'mechanical_plays', // 0055
      'news_ignores', // 0032
      'outside_cards', // 0098
      'plan_chart_lines', // 0081
      'plan_closures', // 0015
      'plan_condition_events', // 0053
      'plan_door_accounts', // 0098
      'plan_hand_holds', // 0078
      'plan_inbox', // 0098
      'plan_sweeps', // 0044
      'position_level_moves', // 0034
      'prep_levels', // 0061
      'prep_runs', // 0061
      'price_alerts', // 0032
      'profit_lock_days', // 0021
      'pyramid_legs', // 0021
      'reminders', // 0035
      'scan_accounts', // 0093
      'schema_migrations',
      'session_notes', // 0039
      'setup_checklist_items', // 0029
      'setups', // 0029
      'signal_plans', // 0080
      'signal_reconciliations', // 0056
      'signal_shadow_outcomes', // 0063
      'signals', // 0052
      'sim_players', // 0055
      'tags', // 0036
      'telegram_mutes_today', // 0035
      'telegram_prefs', // 0035
      'telegram_sends', // 0032
      'telegram_skips', // 0035
      'trade_context_answers', // 0060
      'wait_tasks', // 0047
    ])
  })

  /**
   * The index list is exact for a sharper reason than the table list: `DROP TABLE` takes the
   * table's indexes with it, silently. 0002 rebuilds `cards`, so `idx_cards_account_day` only
   * survives because that migration recreates it by hand. A forgotten recreation leaves a
   * database that is correct and slow, with nothing anywhere to say so — this assertion is the
   * only thing that would notice, and only while it stays exact.
   */
  it('created the indexes the month view, the day view and the open-plans list read through', () => {
    const indexes = temp.db
      .prepare(`SELECT name FROM sqlite_master WHERE type = 'index' AND name NOT LIKE 'sqlite_%'`)
      .all()
      .map((row) => (row as { name: string }).name)
      .sort()

    // `idx_cards_from_plan` arrived with migration 0004 (11c′), beside the query it serves.
    // `idx_cards_ticket` arrived with migration 0008 (day 18): the partial unique index over
    // (account_id, kind, mt5_ticket) that refuses a second fill of one MetaTrader object (D-235).
    // `idx_cards_settles` arrived with 0014 (23B-1c), the rebuild that also recreated the three before it.
    // 0027 (INSTR-1) rebuilt `cards` once more — the four above it recreated by hand — and added two of its own: the
    // child side of the composite reference to an account's definition, and the history's lookup by its definition.
    // 0029 (SET-1) rebuilt `cards` again — the five recreated — and added the child side of its two new references,
    // and the one name-and-version a setup may hold.
    // 0030 (PLAN-1) rebuilt `cards` a fifth time — the seven recreated — and added a plan's group and its analysis.
    expect(indexes).toEqual([
      'idx_accounts_mt5',
      'idx_ai_messages_saved_card', // 0048
      'idx_ai_quality_labels_day', // 0053
      'idx_alert_events_day', // 0018
      'idx_breakout_snapshots_pending', // 0054
      'idx_card_revisions_batch', // 0092
      'idx_card_tags_tag', // 0036
      'idx_cards_account_day',
      'idx_cards_analysis', // 0030
      'idx_cards_attached_to', // 0057
      'idx_cards_author_source', // 0029
      'idx_cards_day_tack', // 0087
      'idx_cards_definition', // 0027
      'idx_cards_from_plan',
      'idx_cards_live_of', // 0057
      'idx_cards_live_revision', // 0057
      'idx_cards_ref', // 0067
      'idx_cards_scenario_group', // 0030
      'idx_cards_settles',
      'idx_cards_setup', // 0029
      'idx_cards_ticket',
      'idx_chart_levels_account_symbol_day', // 0089
      'idx_chart_levels_source_card', // 0089
      'idx_confirmation_history_definition', // 0027
      'idx_day_contexts_day', // 0033
      'idx_day_moods_day', // 0038
      'idx_day_pauses_account', // 0088
      'idx_day_review_snapshots_review', // 0031
      'idx_executor_orders_account', // 0044
      'idx_executor_orders_plan', // 0044
      'idx_images_card',
      'idx_lesson_impressions_account_day', // 0059
      'idx_lesson_impressions_lesson', // 0059
      'idx_lesson_tags_tag', // 0082
      'idx_lessons_from_card', // 0059
      'idx_level_moves_position', // 0034
      'idx_mechanical_plays_day', // 0055
      'idx_plan_condition_events_day', // 0053
      'idx_plan_sweeps_account', // 0044
      'idx_price_alerts_account', // 0032
      'idx_pyramid_legs_day', // 0021
      'idx_reminders_due', // 0035
      'idx_setups_name_version', // 0029
      'idx_signal_plans_account', // 0080
      'idx_signal_reconciliations_account', // 0056
      'idx_signal_shadow_outcomes_account', // 0063
      'idx_signals_day', // 0052
      'idx_wait_tasks_order', // 0047
      'uq_card_revisions_card_batch_role', // 0092
      'uq_card_revisions_card_seq', // 0037
      'uq_executor_orders_part_of', // 0096
      'uq_executor_orders_replaces', // 0078
      'uq_level_move', // 0034
      'uq_plan_inbox_block', // 0098
      'uq_reminder_open_per_card', // 0035
      'uq_reminder_open_per_wait_task', // 0047
      'uq_tags_account_name', // 0036
      'uq_wait_task_doing', // 0047
    ])
  })

  /** SPEC.md §6, integration test 5. */
  it('is a no-op when re-run', () => {
    const secondRun = migrate(temp.db)
    expect(secondRun).toEqual([])

    const versions = temp.db
      .prepare('SELECT version FROM schema_migrations ORDER BY version')
      .all()
      .map((row) => (row as { version: string }).version)

    expect(versions).toEqual(migrationVersions())
  })

  it('records what it applied, so a later file is recognised as pending', () => {
    const rows = temp.db.prepare('SELECT version, applied_at FROM schema_migrations').all()
    expect(rows).toHaveLength(migrationVersions().length)
    expect((rows[0] as { applied_at: string }).applied_at).toMatch(/^\d{4}-\d{2}-\d{2}T/)
  })

  /**
   * **A journal ahead of this code is refused, and nothing is written** (DEPLOY-1, D-970): what an older checkout meets
   * after a rollback that did not put the image back, or after a development tree's `db:migrate` ran against it.
   */
  it('refuses a journal that records a migration newer than any file here — at a start and deliberately — writing nothing', () => {
    temp.db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)').run('9999_from_a_newer_commit.sql', '2026-11-12T09:00:00.000Z')
    const before = temp.db.prepare('SELECT version, applied_at FROM schema_migrations ORDER BY version').all()
    const tables = temp.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all()

    expect(() => migrate(temp.db)).toThrow(MigrationRefused)
    expect(() => migrate(temp.db)).toThrow(/9999_from_a_newer_commit\.sql/)
    expect(() => migrate(temp.db, undefined, { deliberate: true, beforeApply: () => { throw new Error('no image is taken for a refusal') } })).toThrow(/ahead of this code/)

    expect(temp.db.prepare('SELECT version, applied_at FROM schema_migrations ORDER BY version').all()).toEqual(before)
    expect(temp.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all()).toEqual(tables)
    expect(temp.db.pragma('foreign_keys', { simple: true })).toBe(1)
  })
})
