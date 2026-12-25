import type { CardKindDefinition } from '../../shared/card-kinds/types.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { CardImage } from '../../shared/schemas/card-image.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { CARD_COLUMNS_OF_0026, CARD_COLUMNS_OF_0028, CARD_COLUMNS_OF_0029, CARD_COLUMNS_OF_0030, CARD_COLUMNS_OF_0036, CARD_COLUMNS_OF_0043, CARD_COLUMNS_OF_0051, CARD_COLUMNS_OF_0054, CARD_COLUMNS_OF_0057, CARD_COLUMNS_OF_0058, CARD_COLUMNS_OF_0065, CARD_COLUMNS_OF_0066, CARD_COLUMNS_OF_0067, CARD_COLUMNS_OF_0068, CARD_COLUMNS_OF_0069, CARD_COLUMNS_OF_0071, cardBefore0026, withFixtureRef } from './cards-before-0026.ts'
import { CARD_COLUMNS_OF_0079, CARD_COLUMNS_OF_0087, CARD_COLUMNS_OF_0091, CARD_COLUMNS_OF_0096 } from './cards-before-0079.ts'

/**
 * Builders for integration tests. Every value is fixed and explicit — no randomness, no
 * clock — so a failing test fails the same way twice.
 *
 * Ids are readable UUIDs (`…-0001`) rather than generated ones, so a failure message tells you
 * which row it was about.
 */

let sequence = 0

/** A valid, distinct UUID per call. Deterministic within a test file run. */
export function testId(label = ''): string {
  sequence += 1
  const suffix = String(sequence).padStart(12, '0')
  const prefix = label.padEnd(8, '0').slice(0, 8).replaceAll(/[^0-9a-f]/g, '0')
  return `${prefix}-0000-4000-8000-${suffix}`
}

export const INSTANT = '2026-09-09T23:30:00+03:30'

export function makeAccount(overrides: Partial<Account> = {}): Account {
  return {
    id: testId('acc'),
    name: 'Prop challenge',
    account_type: 'PROP',
    broker: 'FTMO',
    currency: 'USD',
    opened_on: '2026-09-01',
    initial_balance_minor: 1_000_000,
    risk_pct_max_bp: null,
    rr_min_hundredths: null,
    daily_loss_max_bp: null,
    mt5_account_number: null,
    archived_at: null,
    created_at: INSTANT,
    updated_at: INSTANT,
    ...overrides,
  }
}

export function makeCard(accountId: string, overrides: Partial<Card> = {}): Card {
  return withFixtureRef({
    id: testId('card'),
    account_id: accountId,
    day: '2026-09-09',
    kind: 'ANALYSIS',
    occurred_at: INSTANT,
    timeframe: 'M15',
    body: 'EURUSD sweeping the Asia high.',
    profit_minor: null,
    loss_minor: null,
    symbol: null,
    direction: null,
    entry_price_scaled: null,
    stop_price_scaled: null,
    target_price_scaled: null,
    volume_lots_hundredths: null,
    risk_input_mode: null,
    risk_pct_bp: null,
    balance_at_plan_minor: null,
    plan_source: null,
    from_plan_card_id: null,
    settles_card_id: null,
    deleted_at: null,
    mt5_ticket: null,
    // Nulled here for the reason `migrate-rebuild.integration.test.ts` states: a row written before a
    // column existed reads back afterwards as itself plus nulls, and that test asserts it by equality.
    commission_minor: null,
    swap_minor: null,
    mt5_broker_time: null,
    amount_minor: null,
    stop_source: null,
    stop_set_broker_time: null,
    startup_stop_scaled: null,
    startup_target_scaled: null, close_stop_scaled: null, close_target_scaled: null,
    pyramid_id: null, leg_index: null, scenario_group_id: null, scenario_label: null, analysis_card_id: null,
    setup_id: null, checklist_answers: null, plan_adherence: null, mistake_tags: null, mt5_position_ticket: null,
    exit_price_scaled: null, exit_price_scale: null, exit_reason: null, closed_volume_lots_hundredths: null,
    author: null, author_source_id: null, copied_from_account: null, copied_from_day: null,
    mfe_price_scaled: null, mae_price_scaled: null, avg_exit_price_scaled: null, excursion_timeframe: null,
    starred: 0, entry_type: null, exit_why: null, missed_at: null, hypo_outcome: null, hypo_at: null, grade: null, plan_sources: null, invalidation_kind: null, invalidation_level_scaled: null, at_1r_action: null, leg2_condition: null, exit_by_minute: null, analysis_symbol: null, live_of_card_id: null, live_revision_id: null, attached_to_card_id: null, body_marks: null, show_on_chart: 0, body_blocks: null, ref: null, trigger_required: null, triggered_at: null, target_rule: null, order_type: null, risk_typed_minor: null, risk_typed_at: null, structural_cancel_price_scaled: null, structural_cancel_reason: null, plan_expiry_broker_minute: null, day_tack: null, moved_to_index: null, moved_to_at: null, target2_price_scaled: null, part1_lots_hundredths: null, sort_index: 0,
    created_at: INSTANT,
    updated_at: INSTANT,
    ...overrides,
  })
}

/**
 * A position on XAUUSD, as the columns hold it: long from 4394.12, stop 4389.41, target 4403.54.
 *
 * The entry and stop are a **real fill of his** — the one `shared/risk.ts` is checked against, and
 * the reason `value_per_unit_minor` is 10000 rather than a guess. Prices are scaled by 100, so
 * `439412` reads 4394.12; the volume is in hundredths, so `2` is 0.02 lot.
 */
export const POSITION = {
  symbol: 'XAUUSD',
  direction: 'LONG',
  entry_price_scaled: 439_412,
  stop_price_scaled: 438_941,
  target_price_scaled: 440_354,
  volume_lots_hundredths: 2,
  risk_input_mode: 'PERCENT',
  risk_pct_bp: 100,
  balance_at_plan_minor: 1_000_000,
} as const satisfies Partial<Card>

/** A TRADE card carrying a full position. */
export function makeTradeCard(accountId: string, overrides: Partial<Card> = {}): Card {
  return makeCard(accountId, {
    kind: 'TRADE',
    timeframe: 'M15',
    body: 'Long off the Asia low.',
    ...POSITION,
    ...overrides,
  })
}

/** A RESULT card, with the two money columns the kind requires. */
export function makeResultCard(accountId: string, overrides: Partial<Card> = {}): Card {
  return makeCard(accountId, {
    kind: 'RESULT',
    timeframe: null,
    profit_minor: 0,
    loss_minor: 0,
    body: 'Closed.',
    ...overrides,
  })
}

/**
 * A valid card of **any** kind, built by reading that kind's payload schema.
 *
 * The kind-conditional columns are filled exactly when the kind declares them and nulled when it
 * does not, which is the same rule the DDL's CHECKs and `CardSchema` (D-015) enforce. So a test
 * that iterates `CARD_KIND_LIST` gets a legal row for every kind — including a fifth one — without
 * this file, or the test, learning what any of them are.
 *
 * `makeCard` and `makeResultCard` above stay: they name a kind because the tests that use them are
 * *about* that kind, which is the one place naming it is the point.
 */
/**
 * A legal value for each column that only some kinds carry, so the builder below can fill exactly
 * the ones a kind declares.
 *
 * A column absent from this map falls back to `null`, which every kind-conditional column allows
 * except the two a RESULT requires — so a future kind-conditional column needs an entry here only
 * if it is non-nullable for somebody.
 */
const SAMPLE_COLUMNS: Record<string, unknown> = {
  timeframe: 'M15',
  profit_minor: 0,
  loss_minor: 0,
  amount_minor: 100_000,
  ...POSITION,
}

/**
 * A kind only a sync writes (`#balance`, 23B-4) always carries the broker's ticket and stamp — its schema requires them.
 * Only such a kind gets these, so no other kind's sample starts holding a ticket a test did not give it.
 */
const SYNC_ONLY_SAMPLE: Record<string, unknown> = { mt5_ticket: 'DEAL:400000001', mt5_broker_time: '2026-10-06T16:31:40' }

export function makeCardOfKind(
  accountId: string,
  kind: CardKindDefinition,
  overrides: Partial<Card> = {},
): Card {
  const declared = Object.keys(kind.schema.shape)
  const filled = Object.fromEntries(
    Object.keys(SAMPLE_COLUMNS).map((column) => [
      column,
      declared.includes(column) ? SAMPLE_COLUMNS[column] : null,
    ]),
  )

  const synced = kind.entry === 'sync-only' ? SYNC_ONLY_SAMPLE : {}
  return makeCard(accountId, { kind: kind.id, ...filled, ...synced, ...overrides })
}

export function makeImage(cardId: string, overrides: Partial<CardImage> = {}): CardImage {
  const id = testId('img')
  return {
    id,
    card_id: cardId,
    file_path: `2026/09/${id}.png`,
    thumb_path: `2026/09/${id}.webp`,
    original_name: 'Screenshot 2026-09-09 233000.png',
    mime_type: 'image/png',
    byte_size: 482_113,
    width: 1920,
    height: 1080,
    sort_index: 0,
    created_at: INSTANT,
    ...overrides,
  }
}

/**
 * An account as the table holds it **before migration 0016** — no `archived_at` (UX-1, D-366). For the migration tests
 * that stop at an earlier migration and write raw rows: the fixture is typed as an `Account`, and so grows a key for
 * every new column, while their database is deliberately an old one (`migrate-soft-delete`'s ADDED_AFTER lists).
 */
export function accountBefore0016(account: Account): Omit<Account, 'archived_at'> {
  return Object.fromEntries(Object.entries(account).filter(([column]) => column !== 'archived_at')) as Omit<Account, 'archived_at'>
}

/** 0023's five (session 6): how a trade was taken, and the position behind it. */
export const CARD_COLUMNS_OF_0023: readonly string[] = ['setup_id', 'checklist_answers', 'plan_adherence', 'mistake_tags', 'mt5_position_ticket']

/** 0024's three (EXIT-PRICE part 1): a result's exit price, its scale, and why it closed. */
export const CARD_COLUMNS_OF_0024: readonly string[] = ['exit_price_scaled', 'exit_price_scale', 'exit_reason']

/** 0025's four (UX-4): who wrote an analysis or a note, and where a pasted one was copied from. */
export const CARD_COLUMNS_OF_0025: readonly string[] = ['author', 'author_label', 'copied_from_account', 'copied_from_day']

/** A card as the table holds it **before migration 0025**, for the migration test that stops at 0024. */
export function cardBefore0025(card: object): Record<string, unknown> {
  return Object.fromEntries(Object.entries(cardBefore0026(card)).filter(([column]) => !CARD_COLUMNS_OF_0025.includes(column)))
}

/** A card as the table holds it **before migration 0024**, for the migration test that stops at 0023. */
export function cardBefore0024(card: object): Record<string, unknown> {
  return Object.fromEntries(Object.entries(cardBefore0025(card)).filter(([column]) => !CARD_COLUMNS_OF_0024.includes(column)))
}

/** A card as the table holds it **before migration 0023**, for the migration tests that stop at 0021 or 0022. */
export function cardBefore0023(card: object): Record<string, unknown> {
  return Object.fromEntries(Object.entries(cardBefore0024(card)).filter(([column]) => !CARD_COLUMNS_OF_0023.includes(column)))
}

/** The columns `cards` has gained since 0017: its own six (day 23C-2, D-375), 0021's two (5L-B2), 0023's five, 0024's three, 0025's four, 0026's four. */
export const CARD_COLUMNS_SINCE_0017: readonly string[] = [
  'stop_source', 'stop_set_broker_time', 'startup_stop_scaled', 'startup_target_scaled', 'close_stop_scaled', 'close_target_scaled',
  'pyramid_id', 'leg_index', ...CARD_COLUMNS_OF_0023, ...CARD_COLUMNS_OF_0024, ...CARD_COLUMNS_OF_0025, ...CARD_COLUMNS_OF_0026, ...CARD_COLUMNS_OF_0028, ...CARD_COLUMNS_OF_0029, ...CARD_COLUMNS_OF_0030, ...CARD_COLUMNS_OF_0036, ...CARD_COLUMNS_OF_0043, ...CARD_COLUMNS_OF_0051, ...CARD_COLUMNS_OF_0054, ...CARD_COLUMNS_OF_0057, ...CARD_COLUMNS_OF_0058, ...CARD_COLUMNS_OF_0065, ...CARD_COLUMNS_OF_0066, ...CARD_COLUMNS_OF_0067, ...CARD_COLUMNS_OF_0068, ...CARD_COLUMNS_OF_0069, ...CARD_COLUMNS_OF_0071, ...CARD_COLUMNS_OF_0079, ...CARD_COLUMNS_OF_0087, ...CARD_COLUMNS_OF_0091, ...CARD_COLUMNS_OF_0096,
]

/**
 * A card as the table holds it **before migration 0017** — without the stop columns, for the migration tests that stop
 * at an earlier migration and write or compare raw rows. The `accountBefore0016` reason, one table along.
 */
export function cardBefore0017(card: object): Record<string, unknown> {
  return Object.fromEntries(Object.entries(card).filter(([column]) => !CARD_COLUMNS_SINCE_0017.includes(column)))
}
