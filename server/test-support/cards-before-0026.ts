import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import { refOf } from '../../shared/card-ref/ref.ts'
import { rowOfCard } from '../repository/card-columns.ts'
import { cardBefore0079 } from './cards-before-0079.ts'
import type { Card } from '../../shared/schemas/card.ts'

/**
 * 0026's four (EXIT-PRICE part 2): a closed trade's two extremes, its average exit, and the bars they were read from.
 *
 * In a file of its own because `fixtures.ts` sits on the ~250 rule; `fixtures.ts` chains its own `cardBefore00NN`
 * helpers through `cardBefore0026`, so every older shape drops these too.
 */
export const CARD_COLUMNS_OF_0026: readonly string[] = ['mfe_price_scaled', 'mae_price_scaled', 'avg_exit_price_scaled', 'excursion_timeframe']

/** 0029's one (SET-1): the id of the AI source a card names — where `author_label` was. */
export const CARD_COLUMNS_OF_0029: readonly string[] = ['author_source_id']

/** 0028's one (UX-5): how much of the position a result's closing deal closed. */
export const CARD_COLUMNS_OF_0028: readonly string[] = ['closed_volume_lots_hundredths']

/**
 * A card as the table holds it **before migration 0029** (SET-1), for the migration tests that stop at 0028 or earlier:
 * the AI's name was a column of the card, `author_label`, where `author_source_id` now is. Null unless `label` is
 * given — a fixture names its source by id, and which name that id had is the test's to say.
 */
export function cardBefore0029(card: object, label: string | null = null): Record<string, unknown> {
  return Object.fromEntries(Object.entries(cardBefore0030(card)).map(([column, value]) => (column === 'author_source_id' ? ['author_label', label] : [column, value])))
}

/** 0030's three (PLAN-1): a plan's either/or group, its label, and the analysis it was drawn from. */
export const CARD_COLUMNS_OF_0030: readonly string[] = ['scenario_group_id', 'scenario_label', 'analysis_card_id']

/** A card as the table holds it **before migration 0030**, for the migration tests that stop at 0029 or earlier. */
export function cardBefore0030(card: object): Record<string, unknown> {
  return Object.fromEntries(Object.entries(cardBefore0036(card)).filter(([column]) => !CARD_COLUMNS_OF_0030.includes(column)))
}

/** 0036's one (FIELD-1D): ★. */
export const CARD_COLUMNS_OF_0036: readonly string[] = ['starred']

/** A card as the table holds it **before migration 0036**, for the migration tests that stop at 0035 or earlier. */
export function cardBefore0036(card: object): Record<string, unknown> {
  return Object.fromEntries(Object.entries(cardBefore0043(card)).filter(([column]) => !CARD_COLUMNS_OF_0036.includes(column)))
}

/** 0043's five (GREEN-3): a plan's entry type, his exit reason, a plan missed and its verdict. */
export const CARD_COLUMNS_OF_0043: readonly string[] = ['entry_type', 'exit_why', 'missed_at', 'hypo_outcome', 'hypo_at']

/** A card as the table holds it **before migration 0043**, for the migration tests that stop at 0042 or earlier. */
export function cardBefore0043(card: object): Record<string, unknown> {
  return Object.fromEntries(Object.entries(cardBefore0051(card)).filter(([column]) => !CARD_COLUMNS_OF_0043.includes(column)))
}

/** 0051's seven (PLAN-3): a grade, what a built plan was derived from, and its five rules. */
export const CARD_COLUMNS_OF_0051: readonly string[] = [
  'grade', 'plan_sources', 'invalidation_kind', 'invalidation_level_scaled', 'at_1r_action', 'leg2_condition', 'exit_by_minute',
]

/** A card as the table holds it **before migration 0051**, for the migration tests that stop at 0050 or earlier. */
export function cardBefore0051(card: object): Record<string, unknown> {
  return Object.fromEntries(Object.entries(cardBefore0054(card)).filter(([column]) => !CARD_COLUMNS_OF_0051.includes(column)))
}

/** 0054's one (BRK-1): the symbol an #analysis reads. */
export const CARD_COLUMNS_OF_0054: readonly string[] = ['analysis_symbol']

/** A card as the table holds it **before migration 0054**, for the migration tests that stop at 0053 or earlier. */
export function cardBefore0054(card: object): Record<string, unknown> {
  return Object.fromEntries(Object.entries(cardBefore0057(card)).filter(([column]) => !CARD_COLUMNS_OF_0054.includes(column)))
}

/** 0057's three (LIVE-1): a #live's trade and revision, and the card any card is drawn under. */
export const CARD_COLUMNS_OF_0057: readonly string[] = ['live_of_card_id', 'live_revision_id', 'attached_to_card_id']

/** A card as the table holds it **before migration 0057**, for the migration tests that stop at 0056 or earlier. */
export function cardBefore0057(card: object): Record<string, unknown> {
  return Object.fromEntries(Object.entries(cardBefore0058(card)).filter(([column]) => !CARD_COLUMNS_OF_0057.includes(column)))
}

/** 0058's one (READ-1): his marks on the text. */
export const CARD_COLUMNS_OF_0058: readonly string[] = ['body_marks']

/** A card as the table holds it **before migration 0058**, for the migration tests that stop at 0057 or earlier. */
export function cardBefore0058(card: object): Record<string, unknown> {
  return Object.fromEntries(Object.entries(cardBefore0065(card)).filter(([column]) => !CARD_COLUMNS_OF_0058.includes(column)))
}

/** 0065's one (PLAN-LINES-1): «نمایش روی چارت» on a #plan. */
export const CARD_COLUMNS_OF_0065: readonly string[] = ['show_on_chart']

/** A card as the table holds it **before migration 0065**, for the migration tests that stop at 0064 or earlier. */
export function cardBefore0065(card: object): Record<string, unknown> {
  return Object.fromEntries(Object.entries(cardBefore0066(card)).filter(([column]) => !CARD_COLUMNS_OF_0065.includes(column)))
}

/** 0066's one (NOTE-1A): what a #note's paragraphs are. */
export const CARD_COLUMNS_OF_0066: readonly string[] = ['body_blocks']

/** A card as the table holds it **before migration 0066**, for the migration tests that stop at 0065 or earlier. */
export function cardBefore0066(card: object): Record<string, unknown> {
  return Object.fromEntries(Object.entries(cardBefore0067(card)).filter(([column]) => !CARD_COLUMNS_OF_0066.includes(column)))
}

/** 0067's one (NOTE-1B): the card's reference id. */
export const CARD_COLUMNS_OF_0067: readonly string[] = ['ref']

/** A card as the table holds it **before migration 0067**, for the migration tests that stop at 0066 or earlier. */
export function cardBefore0067(card: object): Record<string, unknown> {
  return Object.fromEntries(Object.entries(cardBefore0068(card)).filter(([column]) => !CARD_COLUMNS_OF_0067.includes(column)))
}

/** 0068's two (UX-8): a prep-born #plan's «تریگر زد» and its automatic 1R target. */
export const CARD_COLUMNS_OF_0068: readonly string[] = ['trigger_required', 'triggered_at', 'target_rule']

/** A card as the table holds it **before migration 0068**, for the migration tests that stop at 0067 or earlier. */
export function cardBefore0068(card: object): Record<string, unknown> {
  return Object.fromEntries(Object.entries(cardBefore0069(card)).filter(([column]) => !CARD_COLUMNS_OF_0068.includes(column)))
}

/** 0069's one (GREEN-4): how a #trade's opening order was placed. */
export const CARD_COLUMNS_OF_0069: readonly string[] = ['order_type']

/** A card as the table holds it **before migration 0069**, for the migration tests that stop at 0068 or earlier. */
export function cardBefore0069(card: object): Record<string, unknown> {
  return Object.fromEntries(Object.entries(cardBefore0071(card)).filter(([column]) => !CARD_COLUMNS_OF_0069.includes(column)))
}

/** 0071's two (PLAYS-1C): a closed #trade's risk typed afterwards, and its moment. (0070 added none to `cards`.) */
export const CARD_COLUMNS_OF_0071: readonly string[] = ['risk_typed_minor', 'risk_typed_at']

/** A card as the table holds it **before migration 0071**, for the migration tests that stop at 0070 or earlier. */
export function cardBefore0071(card: object): Record<string, unknown> {
  return Object.fromEntries(Object.entries(cardBefore0079(card)).filter(([column]) => !CARD_COLUMNS_OF_0071.includes(column)))
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * **A fixture card with the ref `createCard` gives it** (D-975): the five lowest digits — test ids differ there (`testId`).
 * A pure test's hand-named id (`'trade'`) is no uuid and never reaches the table: it keeps no ref, as an older file's card.
 */
export function withFixtureRef(card: Card): Card {
  return card.ref !== null || !UUID.test(card.id) ? card : { ...card, ref: refOf(CARD_KINDS[card.kind].refLetter, card.id) }
}

/**
 * **A card written into a journal that stops at 0058…0064** — the migration tests of 0059 to 0064 wrote through
 * `createCard`, which since 0065 names a column those journals do not have. Raw, as the table held it.
 */
export function insertCardBefore0065(db: { prepare: (sql: string) => { run: (row: Record<string, unknown>) => unknown } }, card: Card): Card {
  return insertRaw(db, cardBefore0065(rowOfCard(card)), card)
}

/** **A card written into a journal that stops at 0065** — 0066's own migration test, as `insertCardBefore0065`. */
export function insertCardBefore0066(db: { prepare: (sql: string) => { run: (row: Record<string, unknown>) => unknown } }, card: Card): Card {
  return insertRaw(db, cardBefore0066(rowOfCard(card)), card)
}

/** **A card written into a journal that stops at 0066** — 0067's own migration test, as `insertCardBefore0066`. */
export function insertCardBefore0067(db: { prepare: (sql: string) => { run: (row: Record<string, unknown>) => unknown } }, card: Card): Card {
  return insertRaw(db, cardBefore0067(rowOfCard(card)), card)
}

/** **A card written into a journal that stops at 0067** — 0068's own migration test, as `insertCardBefore0067`. */
export function insertCardBefore0068(db: { prepare: (sql: string) => { run: (row: Record<string, unknown>) => unknown } }, card: Card): Card {
  return insertRaw(db, cardBefore0068(rowOfCard(card)), card)
}

/** **A card written into a journal that stops at 0068** — 0069's own migration test, as `insertCardBefore0068`. */
export function insertCardBefore0069(db: { prepare: (sql: string) => { run: (row: Record<string, unknown>) => unknown } }, card: Card): Card {
  return insertRaw(db, cardBefore0069(rowOfCard(card)), card)
}

/** **A card written into a journal that stops at 0070** — 0071's own migration test, as `insertCardBefore0069`. */
export function insertCardBefore0071(db: { prepare: (sql: string) => { run: (row: Record<string, unknown>) => unknown } }, card: Card): Card {
  return insertRaw(db, cardBefore0071(rowOfCard(card)), card)
}

function insertRaw(db: { prepare: (sql: string) => { run: (row: Record<string, unknown>) => unknown } }, row: Record<string, unknown>, card: Card): Card {
  const columns = Object.keys(row)
  db.prepare(`INSERT INTO cards (${columns.join(', ')}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`).run(row)
  return card
}

/**
 * **A card written into a journal that stops at 0054…0056** — the migration tests of 0055 and 0056 wrote through
 * `createCard`, which since 0057 names columns those journals do not have. Raw, as the table held it.
 */
export function insertCardBefore0057(db: { prepare: (sql: string) => { run: (row: Record<string, unknown>) => unknown } }, card: Card): Card {
  const row = cardBefore0057(rowOfCard(card))
  const columns = Object.keys(row)
  db.prepare(`INSERT INTO cards (${columns.join(', ')}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`).run(row)
  return card
}

/**
 * **A card written into a journal that stops at 0051…0053** — the migration tests of 0052 and 0053 wrote through
 * `createCard`, which since 0054 names a column those journals do not have. Raw, as the table held it.
 */
export function insertCardBefore0054(db: { prepare: (sql: string) => { run: (row: Record<string, unknown>) => unknown } }, card: Card): Card {
  const row = cardBefore0054(rowOfCard(card))
  const columns = Object.keys(row)
  db.prepare(`INSERT INTO cards (${columns.join(', ')}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`).run(row)
  return card
}

/**
 * **A card written into a journal that stops at 0043…0050** — the migration tests of 0044 to 0050 wrote through
 * `createCard`, which since 0051 names columns those journals do not have. Raw, as the table held it: its JSON columns
 * as text (`rowOfCard`), and no 0051 column.
 */
export function insertCardBefore0051(db: { prepare: (sql: string) => { run: (row: Record<string, unknown>) => unknown } }, card: Card): Card {
  const row = cardBefore0051(rowOfCard(card))
  const columns = Object.keys(row)
  db.prepare(`INSERT INTO cards (${columns.join(', ')}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`).run(row)
  return card
}

/**
 * **A card written into a journal that stops at 0030…0035** — the migration tests that build a journal one migration
 * short and then apply theirs. The repository's `createCard` names every column of today, so it cannot write there.
 * Raw, as the table held it; a fixture's two JSON columns are null.
 */
export function insertCardBefore0036(db: { prepare: (sql: string) => { run: (row: Record<string, unknown>) => unknown } }, card: object): void {
  const row = cardBefore0036(card)
  const columns = Object.keys(row)
  db.prepare(`INSERT INTO cards (${columns.join(', ')}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`).run(row)
}

/** A card as the table holds it **before migration 0028**, for the migration tests that stop at 0026 or 0027. */
export function cardBefore0028(card: object, label: string | null = null): Record<string, unknown> {
  return Object.fromEntries(Object.entries(cardBefore0029(card, label)).filter(([column]) => !CARD_COLUMNS_OF_0028.includes(column)))
}

/** A card as the table holds it **before migration 0026**, for the migration test that stops at 0025. */
export function cardBefore0026(card: object): Record<string, unknown> {
  return Object.fromEntries(Object.entries(cardBefore0028(card)).filter(([column]) => !CARD_COLUMNS_OF_0026.includes(column)))
}

/**
 * **A card written into a journal that stops at 0036…0042** — the migration tests of 0037 to 0042 wrote through
 * `createCard`, which since 0043 names columns those journals do not have. Raw, as the table held it: its JSON columns
 * as text (`rowOfCard`), and no 0043 column.
 */
export function insertCardBefore0043(db: { prepare: (sql: string) => { run: (row: Record<string, unknown>) => unknown } }, card: Card): void {
  const row = cardBefore0043(rowOfCard(card))
  const columns = Object.keys(row)
  db.prepare(`INSERT INTO cards (${columns.join(', ')}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`).run(row)
}
