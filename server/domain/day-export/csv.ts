import { formatMinorForInput } from '../../../shared/money.ts'
import { formatScaled } from '../../../shared/price.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import type { AnalysisSource, TradeFactV4 } from '../../../shared/schemas/day-review.ts'
import type { Setup } from '../../../shared/schemas/setup.ts'
import type { JournalInstance } from '../../../shared/sim/instance.ts'
import { getSetup, MAIN_PLAY_NAME, NO_SETUP_ID, setupTitle } from '../../../shared/setups/index.ts'
import type { TradeStamps } from '../../../shared/trade-stamps/stamps.ts'
import type { EntryType } from '../../../shared/schemas/entry-type.ts'
import { closeCells } from './close-text.ts'
import { movesCell } from './moves-text.ts'
import type { OrderPart } from './parts-text.ts'
import { STAMP_COLUMNS, stampCells } from './stamp-text.ts'

const HUNDREDTHS = 100
/** Excel reads a UTF-8 file as UTF-8 only when it starts with this; without it his Farsi tags arrive as mojibake. */
export const BOM = '﻿'

export const CSV_COLUMNS = [
  'opened_at', 'closed_at', 'symbol', 'side', 'lots', 'entry', 'stop', 'target', 'avg_exit', 'state', 'net', 'currency', 'r', 'mfe_r', 'mae_r',
  'exit_efficiency_pct', 'setup', 'setup_from_leg_1', 'from_plan', 'followed_plan', 'mistakes', 'analysis_source', 'pyramid', 'leg',
  'sl_moves', 'tp_moves', // STOP-HIST-1 (D-572): appended, so every column before keeps its place
  'tags', 'starred', // FIELD-1D (D-597): his own tags, joined by «، », and ★ as Y/N — appended likewise
  'revisions', // FIELD-1E (D-607): how many saves changed the trade's card after its creation — appended likewise
  ...STAMP_COLUMNS, // GREEN-1 (D-659): what stood behind the entry — appended likewise; his review scripts read the rest
  'entry_type', 'exit_reason', // GREEN-3 (D-688): its plan's entry type, why its results closed (his, else MetaTrader's)
  'entry_source', // EXEC-1 (D-710): PLAN_EXECUTOR or MANUAL — empty when not known — appended likewise (C6)
  'mode', // SIM-1 (SIM-D3, D-738): WORK, or SIM for a simulated day — a new column, never a renamed one (C6)
  'slippage_points', // SIM-2b (SIM-F6, D-749): the points every simulated fill and exit was moved against him; empty in WORK
  'tacked', // DAY-PIN-1 (D-1118): Y while the trade's card is tacked to the top of its day — appended likewise
  'setup_named_after_close', // SETUP-BULK-1 (D-1187): Y when the play was put on the trade after its first exit; empty with no play
  'plan_target2', 'plan_part1_lots', 'order_part', // PLAN-PARTS-2 (D-1243): its plan's second target and first half's lots, and which half its order was — empty on a one-target plan
] as const

/** One position of the day, with everything the row is written from. */
export interface CsvTrade {
  readonly fact: TradeFactV4
  readonly card: Card
  /** The symbol's price scale on this account, or null when the account does not define it: no price is then written. */
  readonly priceScale: number | null
  /** When the last card settling it was filed — null while it is open. */
  readonly closedAt: string | null
  /** His tags on the card, as they read (`tagLabel`), in his order — read now, as the cards are: never a frozen fact. */
  readonly tags: readonly string[]
  /** How many saves changed the card after its creation (FIELD-1E) — read now; 0 for a card never changed. */
  readonly revisions: number
  /** Its entry stamps (GREEN-1) — computed now, as the card shows them; null: none, and seven empty cells. */
  readonly stamps: TradeStamps | null
  /** Its plan's entry type (GREEN-3) — read through the link, never copied; null: no plan, or none said. */
  readonly entryType: EntryType | null
  /** The results that settle it, for why each closed (`exitWhyOf`). */
  readonly results: readonly Pick<Card, 'exit_why' | 'exit_reason'>[]
  /** Its play was named after it closed (`named-at.ts`) — read now, never one of the review's facts. */
  readonly namedAfterClose: boolean
  /** Its plan's second target and first half's lots (0096), through the link; null: no plan, or one target. */
  readonly planParts: Pick<Card, 'target2_price_scaled' | 'part1_lots_hundredths'> | null
  /** Which half its order was, from the executor's ledger; null: a one-target plan's, or not read. */
  readonly orderPart: OrderPart | null
}

/**
 * **`trades.csv` — one row per position** (AI export, D-542): UTF-8 with a BOM, Latin numerals, `\r\n` rows.
 *
 * Every figure is the one the review's facts hold (`TradeFactV4`), so the file cannot disagree with `day.md` or with the
 * card. **A figure that does not exist is an empty cell — never a zero**: an open trade has no net, a trade with no
 * stop when set has no R. Money has no thousands separator and no currency in the cell; the currency has its own
 * column. Nothing here is a float: each cell is an integer printed at its scale.
 */
export function tradesCsv(trades: readonly CsvTrade[], currency: string, setups: readonly Setup[], mode: JournalInstance = 'WORK', slippagePoints: number | null = null): string {
  const rows = trades.map((trade) => [...rowOf(trade, currency, setups), mode, slippagePoints === null ? '' : String(slippagePoints), yesNo(trade.card.day_tack !== null), playNamedAfterClose(trade), ...partCells(trade)])
  return BOM + [CSV_COLUMNS, ...rows].map((cells) => cells.map(cell).join(',')).join('\r\n') + '\r\n'
}

function rowOf({ fact, card, priceScale, closedAt, tags, revisions, stamps, entryType, results }: CsvTrade, currency: string, setups: readonly Setup[]): string[] {
  const price = (scaled: number | null): string => (scaled === null || priceScale === null ? '' : formatScaled(scaled, priceScale))
  const hundredths = (value: number | null): string => (value === null ? '' : formatScaled(value, HUNDREDTHS))
  return [
    fact.occurred_at, closedAt ?? '', fact.symbol ?? '', fact.direction ?? '', hundredths(card.volume_lots_hundredths),
    price(card.entry_price_scaled), price(card.stop_price_scaled), price(card.target_price_scaled), price(card.avg_exit_price_scaled),
    fact.state, fact.net_minor === null ? '' : formatMinorForInput(fact.net_minor), currency,
    hundredths(fact.r_hundredths), hundredths(fact.mfe_r_hundredths), hundredths(fact.mae_r_hundredths), hundredths(fact.exit_efficiency_bp),
    setupName(setups, fact.setup_id), fact.setup_id === null ? '' : yesNo(fact.setup_inherited), yesNo(fact.from_plan), fact.adherence ?? '',
    fact.mistake_tags.join(' '), sourceText(fact.analysis_source), fact.pyramid_id ?? '', fact.leg_index === null ? '' : String(fact.leg_index),
    movesCell(fact.moves, 'SL'), movesCell(fact.moves, 'TP'), tags.join('، '), yesNo(card.starred === 1),
    String(revisions), ...stampCells(stamps), ...closeCells(entryType, results),
    stamps?.entry_source ?? '',
  ]
}

const yesNo = (value: boolean): string => (value ? 'Y' : 'N')

/** Empty when the trade names no play: there is nothing to have been named, before or after. */
const playNamedAfterClose = ({ fact, namedAfterClose }: CsvTrade): string => (fact.setup_id === null ? '' : yesNo(namedAfterClose))

const partCells = ({ planParts, orderPart, priceScale }: CsvTrade): string[] => [
  planParts?.target2_price_scaled == null || priceScale === null ? '' : formatScaled(planParts.target2_price_scaled, priceScale),
  planParts?.part1_lots_hundredths == null ? '' : formatScaled(planParts.part1_lots_hundredths, HUNDREDTHS),
  orderPart === null ? '' : String(orderPart),
]

/** `SP2L v1.0`; `Main` for the built-in play (HOUG-1, D-1026); empty when the trade names none at all. */
export function setupName(setups: readonly Setup[], id: string | null): string {
  if (id === null) return ''
  if (id === NO_SETUP_ID) return MAIN_PLAY_NAME
  const setup = getSetup(setups, id)
  return (setup === null ? null : setupTitle(setup)) ?? id
}

/**
 * **A setup's name and version, apart** (PLAY-1A, D-991): a play is a setup's NAME, stable across its versions, so the
 * statistics group by `name` and show the versions under it. `Main` / empty for the built-in play (HOUG-1); both empty
 * when the card names none; an id the list no longer holds is its own name, as `setupName` spells it.
 */
export function setupParts(setups: readonly Setup[], id: string | null): { readonly name: string; readonly version: string } {
  if (id === null) return { name: '', version: '' }
  if (id === NO_SETUP_ID) return { name: MAIN_PLAY_NAME, version: '' }
  const setup = getSetup(setups, id)
  return setup === null || setup.name === null || setup.version === null ? { name: id, version: '' } : { name: setup.name, version: setup.version }
}

/** `own`, `AI: Claude`, or empty when the trade's plan was drawn from no analysis (or it has no plan). */
export function sourceText(source: AnalysisSource): string {
  if (source.how === 'none') return ''
  return source.how === 'own' ? 'own' : `AI: ${source.name ?? 'unnamed'}`
}

/**
 * RFC 4180: a cell holding a comma, a quote or a line break is quoted, and its quotes doubled.
 *
 * **And a cell is never a formula** (`data-integrity-reviewer`): a setup he named `=SP2L` or `@breakout` would be run
 * by Excel as one. Text starting with `=`, `+` or `@` is written after an apostrophe, which Excel shows as text. A
 * leading `-` is left alone: it is how every negative figure here starts, and no figure starts with the other three.
 */
export function cell(text: string): string {
  const plain = /^[=+@]/.test(text) ? `'${text}` : text
  return /[",\r\n]/.test(plain) ? `"${plain.replaceAll('"', '""')}"` : plain
}
