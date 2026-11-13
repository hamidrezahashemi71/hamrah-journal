import type { JournalInstance } from '../../shared/sim/instance.ts'
import { STATS_FORMULAS } from '../domain/stats/formulas.ts'
import type { ColumnDoc } from './columns/column.ts'
import type { Dataset } from './datasets.ts'

/** Bumped when a column is removed or its meaning changes. A new column is not a new version (C6: added, never renamed). */
export const SCHEMA_VERSION = 1

const RULES = 'C:\\Forex Trading\\research\\RESEARCH_RULES.md'

/**
 * **`DATA_DICTIONARY.md` — every column of every dataset, from the registry the CSVs are written by** (ANALYTICS-1).
 * Nothing in it depends on the clock or on the rows, so two exports of one journal write the same file.
 */
export function dataDictionary(datasets: readonly Dataset[], mode: JournalInstance): string {
  return [
    '# DATA DICTIONARY — hamrah-journal analytics export',
    '',
    `schema_version: ${String(SCHEMA_VERSION)} · mode: ${mode}`,
    '',
    'These files are the one contract analysis reads (Claude, FX LAB, a notebook) — never the journal\'s tables. Each',
    'file is one view; its columns are listed below in file order. **frozen**: read as stored on the card or row.',
    '**derived**: computed at export by the named function — the same one the card shows it with.',
    '',
    '## Read this before adding anything up',
    '',
    '- **Dollars are the measure of record; R is context (R5).** `R = net / risk_at_entry`. `risk_at_entry` is not',
    '  constant: it shrinks under the 3 %-drawdown halving (rule 15c), so a win taken late in a drawdown counts double in',
    '  R and the same in money. **Σ R and Σ dollars can therefore differ in SIGN over the same rows** — one backtest',
    '  column showed Σ R +7.84 with net −$344.53. Every R column ships beside its money column; report both.',
    '- **An empty cell is unknown, never zero.** A trade with no stop has no R; an open trade has no net. Each column',
    '  says what its empty cell means. No cell is ever NaN or infinite.',
    '- **Numbers are decimal strings** printed from integers — prices at the instrument\'s own scale, money in the row\'s',
    '  `currency`. Nothing in this export was ever a float.',
    '- **Two walls of time, never mixed:** `journal_day` is his LOCAL calendar day (the tab a card is filed on; the',
    '  `--from/--to` range filters on it); `broker_day` is the broker\'s calendar day of a fill.',
    '- **WORK and SIM are never in one export.** `mode` says which; an export folder holds one mode only.',
    '- **Untaken plans are rows** (`v_plans_enriched`, `trades_n` = 0): the unbiased sample of what he anticipated.',
    '- **ATR is always over 14 CLOSED bars, and each column names which one** — never a forming bar (R3, R4). A built',
    '  plan’s stop buffer and «ورود دور از سطح پلن» use the mean high − low of 14 M5 bars, floored to the tick (D-836);',
    '  SIG-A’s signals the TRUE range of 14 M1 bars (`v_signals.atr`); BRK-1’s snapshot the TRUE range of 14 M5 bars',
    '  (`v_breakouts.brk_atr`, D-868) — the reference scripts’ ATR, the previous close’s gap in it.',
    `- R3 (no constant in price units), R4 (completed bars only) and R5 are in \`${RULES}\`; a column shaped by one cites it.`,
    '',
    ...datasets.flatMap((dataset) => section(dataset)),
    ...formulas(),
  ].join('\n')
}

/** **The statistics page's figures** (STATS-1B, D-905 … D-907; STATS-1C, D-986) — how each is made from the columns above. */
function formulas(): string[] {
  return [
    '## The statistics page’s figures (STATS-1B, STATS-1C)',
    '',
    'Computed on every read from the files above, stored nowhere. Money leads every R (R5); a figure of fewer than its',
    'minimum n is its n and «نمونه کم» only — except STATS-1C’s expectancy figures, which stay, marked «نمونه کم است».',
    'His rules are read as Settings stand at the export.',
    '',
    '| figure | how it is made |',
    '|---|---|',
    ...STATS_FORMULAS.map((line) => `| ${escape(line.figure)} | ${escape(line.formula)} |`),
    '',
  ]
}

function section(dataset: Dataset): string[] {
  return [
    `## ${dataset.view}.csv`,
    '',
    '| column | unit | frozen / derived | source | empty means | rule |',
    '|---|---|---|---|---|---|',
    ...dataset.columns.map(row),
    '',
  ]
}

const row = (column: ColumnDoc): string =>
  `| \`${column.name}\` | ${escape(column.unit)} | ${column.origin} | ${escape(column.source)} | ${escape(column.nullMeans)} | ${column.rule ?? ''} |`

const escape = (text: string): string => text.replaceAll('|', '\\|')
