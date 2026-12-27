import fs from 'node:fs'
import path from 'node:path'

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import { getAccount } from '../repository/accounts.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { addDayContext } from '../repository/day-contexts.ts'
import { addDayMood } from '../repository/day-moods.ts'
import { createSetup } from '../repository/setups.ts'
import { createTag, setCardTags } from '../repository/tags.ts'
import { makeCardOfKind } from '../test-support/fixtures.ts'
import { barsStub, DAY, makeExportRoot, NOW_MS, quoteStub, seedScanAccount, snapshotOf, stateIn, turnOn, watching } from '../test-support/scan-look.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createScanListener } from './listener.ts'

/**
 * **What the snapshot may never hold — planted, and looked for** (SCAN-1 commit 4, D-1194; the plan's §6, Amendment A item
 * 4): a seeded day — an account, a play, a #plan and its #trade on the open position, a tag, his call of the day, his mood
 * — then EVERY text column of the migrated schema (read from `pragma_table_info`, so a column added later is planted too)
 * set to `SENTINEL-Ω-<table>.<column>` wherever the table's own rules let free text stand, beside a secret file and a
 * picture. One full look; no sentinel, no secret, no picture's name and no data-folder path in any byte of the three files.
 *
 * Only the columns below are left as they were: keys and moments the look reads to find the day, and the few fields the
 * contract prints by design (a play's name and version, a symbol, a ref) — each refused by the contract's own patterns if
 * it ever held more.
 *
 * Red-proofed against this file alone: a card's text planted into a printed field.
 */
const originalTz = process.env.TZ
beforeAll(() => { process.env.TZ = 'Asia/Tehran' })
afterAll(() => { process.env.TZ = originalTz })

/**
 * **Left as they are, by name** — each a key (an id), a day or a moment, or a word of a fixed list (a kind, status, state,
 * source, side, direction, span, symbol, currency, account type, version, timeframe): what the look reads to place the
 * day, and none of it text of his. A column not named here is planted — so a column added later is planted by default.
 */
const KEPT_BY_TABLE: Readonly<Record<string, string>> = {
  account_guard_settings: 'account_id updated_at',
  accounts: 'id account_type currency opened_on created_at updated_at archived_at',
  ai_messages: 'id thread_id saved_card_id created_at',
  ai_quality_labels: 'id account_id broker_day signal_id card_id message_id labelled_at',
  ai_sources: 'id created_at updated_at',
  ai_threads: 'id account_id broker_day created_at',
  alert_events: 'id account_id broker_day broker_time day occurred_at',
  alert_pushes: 'alert_id state line_id updated_at',
  alert_voids: 'alert_id voided_at',
  breakout_snapshots: 'card_id account_id auto_analysis_card_id brk_computed_at brk_outcome_at',
  broker_clock_offsets: 'account_id broker_day measured_at noticed_at',
  card_images: 'id card_id created_at',
  card_revisions: 'card_id batch_id',
  card_tags: 'card_id tag_id added_at',
  cards: 'id account_id day kind occurred_at timeframe symbol direction from_plan_card_id settles_card_id created_at updated_at deleted_at mt5_broker_time stop_set_broker_time pyramid_id setup_id author_source_id copied_from_day scenario_group_id analysis_card_id missed_at hypo_at analysis_symbol live_of_card_id attached_to_card_id ref triggered_at risk_typed_at moved_to_at',
  chart_levels: 'id account_id symbol day kind source_card_id created_at updated_at removed_at',
  context_proposals: 'id account_id broker_day symbol computed_at',
  day_contexts: 'id account_id day set_at source measured_at symbol',
  day_ends: 'id account_id broker_day ended_at',
  day_moods: 'id account_id broker_day',
  day_pauses: 'id account_id broker_day paused_at span ends_at ended_at',
  day_review_snapshots: 'id review_id taken_at',
  day_reviews: 'id account_id day tomorrow_seen_at created_at updated_at',
  day_routines: 'account_id broker_day prep_confirmed_at no_trade_card_id finished_at',
  day_watch: 'account_id broker_day',
  deleted_card_tickets: 'account_id kind card_id deleted_at',
  edge_health: 'id account_id symbol computed_at',
  entry_triggers: 'card_id account_id answered_at',
  executor_orders: 'id account_id plan_card_id status expires_broker cancel_id created_at updated_at cancel_at ended_broker expires_at settled_at',
  executor_settlements: 'order_id ended_broker decided_at read_at prior_ended_broker',
  instrument_confirmation_history: 'id account_id symbol confirmed_at replaced_at',
  instruments: 'account_id symbol created_at updated_at spec_read_at',
  lesson_impressions: 'id lesson_id account_id broker_day shown_at responded_at',
  lesson_tags: 'lesson_id tag_id added_at',
  lessons: 'id account_id from_card_id status created_at updated_at deleted_at',
  mechanical_plays: 'id account_id symbol broker_day side plan_card_id decided_at',
  news_ignores: 'account_id value_id broker_day created_at',
  plan_chart_lines: 'card_id set_at',
  plan_closures: 'id card_id source broker_time closed_at created_at',
  plan_condition_events: 'id account_id card_id symbol side broker_day detected_at',
  plan_hand_holds: 'card_id account_id held_at released_at',
  plan_sweeps: 'card_id account_id broker_day',
  position_level_moves: 'id account_id broker_time source recorded_at',
  prep_levels: 'run_id kind',
  prep_runs: 'id account_id broker_day symbol computed_at_broker imported_at source card_id',
  price_alerts: 'id account_id symbol direction card_id state armed_broker_day fired_at created_at',
  profit_lock_days: 'account_id broker_day peak_broker_time last_broker_time',
  pyramid_legs: 'account_id broker_day pyramid_id broker_time occurred_at',
  reminders: 'id card_id wait_task_id due_at status fired_at telegram_next_at created_at updated_at',
  scan_accounts: 'account_id consented_at',
  schema_migrations: 'version applied_at',
  session_notes: 'updated_at',
  setup_checklist_items: 'setup_id item_id',
  setups: 'id version retired_at created_at updated_at',
  signal_plans: 'signal_id card_id account_id made_at',
  signal_reconciliations: 'signal_id account_id trade_card_id reconciled_at',
  signal_shadow_outcomes: 'signal_id account_id computed_at',
  signals: 'id account_id symbol broker_day side status detected_at',
  sim_players: 'account_id of_account_id switched_at created_at',
  tags: 'id account_id archived_at created_at',
  telegram_mutes_today: 'account_id broker_day muted_at',
  telegram_prefs: 'updated_at',
  telegram_sends: 'alert_id state next_at updated_at',
  telegram_skips: 'alert_id skipped_at',
  trade_context_answers: 'card_id account_id answered_at',
  wait_tasks: 'id account_id kind status created_at started_at done_at',
}
/**
 * And for their own reasons: his play's label, printed by the contract on purpose (`Play`); and the folder he consented
 * to, which the look compares and never prints — planted, it turns the switch off and nothing is looked at.
 */
const KEPT_FOR_A_REASON: readonly string[] = ['setups.name', 'setups.version', 'scan_accounts.consented_folder']
const KEPT = new Set([...Object.entries(KEPT_BY_TABLE).flatMap(([table, columns]) => columns.split(' ').filter((one) => one !== '').map((column) => `${table}.${column}`)), ...KEPT_FOR_A_REASON])

let temp: TempDb
let exportRoot: ReturnType<typeof makeExportRoot>
beforeEach(() => {
  temp = makeTempDb()
  exportRoot = makeExportRoot()
})
afterEach(() => {
  temp.cleanup()
  exportRoot.cleanup()
})

function seedDay(): { accountId: string } {
  const account = seedScanAccount(temp.db)
  turnOn(temp.db, account.id, exportRoot.folder)
  const play = createSetup(temp.db, crypto.randomUUID(), { name: 'Pullback', version: '2', description: 'his own rules of the play', own_exit_plan: 0, rr_min_hundredths: null, day_context: null, checklist: [] }, '2026-12-01T08:00:00.000Z')
  const plan = temp.db.prepare('SELECT id FROM cards WHERE account_id = ?').get(account.id) as { id: string } | undefined
  temp.db.prepare('UPDATE cards SET setup_id = ? WHERE id = ?').run(play.id, plan?.id)
  const trade = createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.TRADE, {
    day: DAY, symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 368_250, stop_price_scaled: 367_840, target_price_scaled: 369_070, volume_lots_hundredths: 30,
    from_plan_card_id: plan?.id ?? null, setup_id: play.id, mt5_position_ticket: 'POSITION:1234567890', body: 'what he wrote on the trade',
    occurred_at: `${DAY}T12:28:21.000+03:30`, created_at: `${DAY}T12:28:30.000+03:30`,
  }), BY_OWNER)
  // A second plan, still open, on the same play — the open plans' path carries his text too.
  createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.PLAN, {
    day: DAY, symbol: 'XAUUSD', direction: 'SHORT', entry_price_scaled: 369_900, stop_price_scaled: 370_300, target_price_scaled: 369_100, setup_id: play.id,
    body: 'why he would sell there', occurred_at: `${DAY}T13:10:00.000+03:30`, created_at: `${DAY}T13:10:00.000+03:30`,
  }), BY_OWNER)
  const tag = createTag(temp.db, account.id, crypto.randomUUID(), { name: 'revenge', colour: 'teal', emoji: null }, '2026-12-09T09:00:00.000Z')
  setCardTags(temp.db, trade.id, [tag.id], '2026-12-09T09:00:00.000Z')
  addDayContext(temp.db, { id: crypto.randomUUID(), account_id: account.id, day: DAY, context: 'DOWN', set_at: '2026-12-09T09:31:00.000Z', note: 'his reason', source: 'OWNER', symbol: 'XAUUSD' })
  addDayMood(temp.db, { id: crypto.randomUUID(), account_id: account.id, broker_day: DAY, at: '2026-12-09T09:32:00.000Z', mood: 'TIRED', note: 'slept badly' })
  return { accountId: account.id }
}

/** Every TEXT column of the migrated schema, as `table.column`. */
function textColumns(): string[] {
  const tables = temp.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all() as { name: string }[]
  return tables.flatMap(({ name: table }) => (temp.db.prepare('SELECT name, type FROM pragma_table_info(?)').all(table) as { name: string; type: string }[])
    .filter(({ type }) => /TEXT/i.test(type)).map(({ name: column }) => `${table}.${column}`))
}

/** Every text column free text can stand in, set to its sentinel — one column at a time, each kept or refused by the table. */
function plantEverywhere(): string[] {
  const planted: string[] = []
  const tables = temp.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all() as { name: string }[]
  for (const { name: table } of tables) {
    const columns = temp.db.prepare('SELECT name, type FROM pragma_table_info(?)').all(table) as { name: string; type: string }[]
    for (const { name: column, type } of columns) {
      if (!/TEXT/i.test(type) || KEPT.has(`${table}.${column}`)) continue
      const sentinel = `SENTINEL-Ω-${table}.${column}`
      try {
        const changed = temp.db.transaction(() => temp.db.prepare(`UPDATE "${table}" SET "${column}" = ?`).run(sentinel).changes)()
        if (changed > 0) planted.push(`${table}.${column}`)
      } catch {
        // the table's own CHECK, trigger or key refuses free text in this column: nothing of his can stand there
      }
    }
  }
  return planted
}

describe('the snapshot never holds', () => {
  it('leaves unplanted only columns the schema has — the list never names one that is gone', () => {
    const columns = new Set(textColumns())
    expect([...KEPT].filter((one) => !columns.has(one))).toEqual([])
  })

  it('a card’s text, a note, a tag, his reason or mood, a secret, a picture or a data-folder path — by a planted sentinel', async () => {
    const { accountId } = seedDay()
    fs.mkdirSync(path.join(temp.dataRoot, 'secrets'), { recursive: true })
    fs.writeFileSync(path.join(temp.dataRoot, 'secrets', 'telegram.json'), '{"token":"SENTINEL-Ω-secret"}')
    const planted = plantEverywhere()
    // The planting reached his text where it lives — else this test proves nothing.
    expect(planted).toEqual(expect.arrayContaining(['accounts.name', 'cards.body', 'tags.name', 'day_contexts.note', 'day_moods.note', 'setups.description']))

    const reported: unknown[] = []
    const listener = createScanListener({
      db: temp.db, exportRoot: exportRoot.root, journalRoots: [temp.dataRoot], quotes: quoteStub(), bars: barsStub(), calendar: { of: () => null }, sim: false,
      language: () => 'fa', clock: () => NOW_MS, report: (cause) => reported.push(cause), log: () => undefined,
    })
    const account = getAccount(temp.db, accountId)
    if (account === null) throw new Error('the seeded account is gone')
    listener.afterGuard(new Date(NOW_MS), { status: watching(account), live: snapshotOf() })
    await listener.idle()
    expect(reported).toEqual([])

    const state = stateIn(exportRoot.folder)
    expect(state?.status).toBe('LIVE') // a whole look ran over the planted day
    const pullback = { name: 'Pullback', version: '2' }
    expect(state).toMatchObject({ plans: [{ play: pullback }], trades_today: [{ play: pullback }], positions: [{ trade_ref: expect.any(String) as string }] })
    const files = fs.readdirSync(exportRoot.folder)
    expect(files.sort()).toEqual(['FORMAT.md', 'bars_53270668_XAUUSD.csv', 'state_53270668_XAUUSD.json'])
    for (const file of files) {
      const text = fs.readFileSync(path.join(exportRoot.folder, file), 'utf8')
      expect(text, file).not.toContain('SENTINEL')
      expect(text, file).not.toContain('Ω')
      for (const word of ['secrets', 'media', 'telegram', temp.dataRoot, 'revenge', 'his reason', 'slept badly', 'what he wrote', 'why he would sell']) expect(text, `${file}: ${word}`).not.toContain(word)
    }
  })
})
