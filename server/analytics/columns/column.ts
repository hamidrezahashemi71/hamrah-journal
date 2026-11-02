/**
 * **One column of an analytics dataset, as the data dictionary states it** (ANALYTICS-1).
 *
 * The registry of a dataset is an ordered list of these: its order IS the CSV's column order, and each entry IS the
 * column's line in `DATA_DICTIONARY.md` — so a column cannot be exported undocumented, nor documented and not exported.
 *
 * - `frozen`: read as stored, by the SQL view (`views.sql`). His edit of a card changes it; nothing recomputes it.
 * - `derived`: computed at export by the function named in `source` — the same one the card shows it with.
 */
export type Origin = 'frozen' | 'derived'

/** A research rule (`research/RESEARCH_RULES.md`) a column exists because of, or is shaped by. */
export type ResearchRule = 'R3' | 'R4' | 'R5'

export interface ColumnDoc {
  readonly name: string
  readonly unit: string
  readonly source: string
  readonly origin: Origin
  /** What an empty cell means — never "zero". */
  readonly nullMeans: string
  readonly rule?: ResearchRule
}

/** The units used across the datasets, spelled once so two columns of one kind never describe it two ways. */
export const UNIT = {
  id: 'text id',
  text: 'text',
  day: 'YYYY-MM-DD',
  instant: 'ISO-8601 instant with offset',
  utc: 'ISO-8601 instant, UTC (…Z)',
  price: 'decimal string at the instrument\'s own price scale',
  lots: 'decimal string, lots (2 places)',
  money: 'decimal string, the account\'s currency (2 places)',
  r: 'decimal string, R (2 places)',
  pct: 'decimal string, percent (2 places)',
  minutes: 'integer minutes',
  seconds: 'integer seconds',
  count: 'integer count',
  bp: 'integer basis points (500 = 5.00 %)',
  yn: 'Y or N',
  mode: 'WORK or SIM',
  currency: 'ISO currency code',
} as const

/**
 * Who played the row (SIM-4, D-882): a mechanical row is never counted as his. The last column of every view when SIM-4
 * added it; a column added since follows it (C6: new columns go at the end, so no column ever moves).
 */
export const ACTOR: ColumnDoc = {
  name: 'actor', unit: 'OWNER or MECHANICAL', origin: 'frozen', nullMeans: 'never empty',
  source: 'sim_players (0055): a row of the simulator\'s mechanical player\'s twin account is MECHANICAL, every other OWNER',
}

/** The columns every card-row dataset starts with. */
export const IDENTITY: readonly ColumnDoc[] = [
  { name: 'card_id', unit: UNIT.id, source: 'cards.id', origin: 'frozen', nullMeans: 'never empty' },
  { name: 'account_id', unit: UNIT.id, source: 'cards.account_id', origin: 'frozen', nullMeans: 'never empty' },
  { name: 'mode', unit: UNIT.mode, source: 'accounts.account_type: SIM is SIM, every other type WORK (SIM-D3)', origin: 'frozen', nullMeans: 'never empty' },
  { name: 'currency', unit: UNIT.currency, source: 'accounts.currency — the unit of every money column of the row', origin: 'frozen', nullMeans: 'never empty' },
  { name: 'journal_day', unit: UNIT.day, source: 'cards.day — his LOCAL calendar day, the tab the card is filed on; --from/--to filter on it', origin: 'frozen', nullMeans: 'never empty' },
  { name: 'occurred_at', unit: UNIT.instant, source: 'cards.occurred_at', origin: 'frozen', nullMeans: 'never empty' },
]

/** A price column of a card, scaled by the account's own definition of its symbol (C4). */
export const priceColumn = (name: string, stored: string): ColumnDoc => ({
  name, unit: UNIT.price, source: `cards.${stored} ÷ instruments.price_scale of the card's own account`, origin: 'frozen',
  nullMeans: 'not set on the card, or the account defines no such symbol (nothing to scale it by)',
})
