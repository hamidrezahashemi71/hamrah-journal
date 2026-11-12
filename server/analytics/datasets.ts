import type { Db } from '../db/connection.ts'
import type { DayReviewInput } from '../domain/day-review/input.ts'
import { readDayReviewInput } from '../http/day-review-input.ts'
import { readAccountReads } from './account-reads.ts'
import { BREAKOUT_COLUMNS } from './columns/breakouts.ts'
import type { ColumnDoc } from './columns/column.ts'
import { DAY_COLUMNS } from './columns/days.ts'
import { PLAN_COLUMNS } from './columns/plans.ts'
import { SIGNAL_COLUMNS } from './columns/signals.ts'
import { TRADE_COLUMNS } from './columns/trades.ts'
import type { AccountReads } from './derive/account.ts'
import type { Cells } from './derive/cells.ts'
import { deriveDay, derivePlans } from './derive/plans-and-days.ts'
import { deriveTrades } from './derive/trades.ts'
import type { ViewName } from './install.ts'
import { DatasetIncoherent } from './dataset-error.ts'

/** Which rows an export covers: one account or all, and a range of journal days, both ends included. */
export interface Scope {
  readonly accountId: string | null
  readonly from: string
  readonly to: string
}

export interface Dataset {
  readonly view: ViewName
  readonly columns: readonly ColumnDoc[]
  /** Cells in `columns`' order; null is an empty cell. */
  readonly rows: readonly (readonly (string | null)[])[]
}

/**
 * The derived half of each card-row dataset, from one day's input and its account's reads (`readAccountReads`, once
 * per account). Injected only by the test that proves the cross-check.
 */
export interface Derivers {
  readonly trades: (input: DayReviewInput, account: AccountReads) => Map<string, Cells>
  readonly plans: (input: DayReviewInput) => Map<string, Cells>
  readonly day: (input: DayReviewInput, account: AccountReads) => Cells
}

export const DERIVERS: Derivers = { trades: deriveTrades, plans: derivePlans, day: deriveDay }

type ViewRow = Readonly<Record<string, unknown>>

const CARD_ORDER = 'ORDER BY account_id, journal_day, occurred_at, card_id'

/**
 * **The datasets, frozen half joined to derived half** (D-792, D-793), rows in a fixed order so two exports of the
 * same journal are the same bytes. Expects `installAnalyticsViews` to have run on `db`.
 *
 * The frozen half says which rows exist; the derived half is computed per (account, journal day) through the daily
 * review's own reader. **The two populations must agree exactly**: a view row with no derived row, or a derived row
 * with no view row, throws — the export is refused rather than written with blank cells that would read as "unknown".
 */
export function readDatasets(db: Db, scope: Scope, derivers: Derivers = DERIVERS): Dataset[] {
  const where = 'WHERE (@account IS NULL OR account_id = @account) AND journal_day BETWEEN @from AND @to'
  const params = { account: scope.accountId, from: scope.from, to: scope.to }
  const select = (view: ViewName, order: string): ViewRow[] => db.prepare<typeof params, ViewRow>(`SELECT * FROM ${view} ${where} ${order}`).all(params)

  const days = select('v_days', 'ORDER BY account_id, journal_day')
  const derived = new Map<string, { trades: Map<string, Cells>; plans: Map<string, Cells>; day: Cells }>()
  const accounts = new Map<string, AccountReads>()
  for (const day of days) {
    const accountId = text(day.account_id)
    const account = accounts.get(accountId) ?? readAccountReads(db, accountId)
    accounts.set(accountId, account)
    const input = readDayReviewInput(db, accountId, text(day.journal_day))
    derived.set(dayKey(day), { trades: derivers.trades(input, account), plans: derivers.plans(input), day: derivers.day(input, account) })
  }
  const of = (row: ViewRow) => {
    const found = derived.get(dayKey(row))
    if (found === undefined) throw new DatasetIncoherent(`no day row for ${dayKey(row)}`)
    return found
  }

  return [
    { view: 'v_trades_enriched', columns: TRADE_COLUMNS, rows: joined('trade', select('v_trades_enriched', CARD_ORDER), TRADE_COLUMNS, (row) => of(row).trades, derived, 'trades') },
    { view: 'v_plans_enriched', columns: PLAN_COLUMNS, rows: joined('plan', select('v_plans_enriched', CARD_ORDER), PLAN_COLUMNS, (row) => of(row).plans, derived, 'plans') },
    { view: 'v_days', columns: DAY_COLUMNS, rows: days.map((row) => cellsOf(row, of(row).day, DAY_COLUMNS)) },
    { view: 'v_breakouts', columns: BREAKOUT_COLUMNS, rows: select('v_breakouts', 'ORDER BY account_id, journal_day, card_id').map((row) => cellsOf(row, {}, BREAKOUT_COLUMNS)) },
    { view: 'v_signals', columns: SIGNAL_COLUMNS, rows: select('v_signals', 'ORDER BY account_id, journal_day, signal_time, symbol').map((row) => cellsOf(row, {}, SIGNAL_COLUMNS)) },
  ]
}

function joined(
  what: string, rows: readonly ViewRow[], columns: readonly ColumnDoc[], derivedOf: (row: ViewRow) => Map<string, Cells>,
  all: ReadonlyMap<string, { readonly trades: Map<string, Cells>; readonly plans: Map<string, Cells> }>, key: 'trades' | 'plans',
): (string | null)[][] {
  const viewIds = new Set(rows.map((row) => text(row.card_id)))
  for (const day of all.values()) {
    for (const id of day[key].keys()) {
      if (!viewIds.has(id)) throw new DatasetIncoherent(`${what} ${id} is derived but is not a row of its view — the two populations differ`)
    }
  }
  return rows.map((row) => {
    const cells = derivedOf(row).get(text(row.card_id))
    if (cells === undefined) throw new DatasetIncoherent(`${what} ${text(row.card_id)} is a row of its view but has no derived row — the two populations differ`)
    return cellsOf(row, cells, columns)
  })
}

/** One row in the registry's order: a frozen column from the view, a derived one from its cells — each must exist. */
function cellsOf(row: ViewRow, derived: Cells, columns: readonly ColumnDoc[]): (string | null)[] {
  return columns.map((column) => {
    const from = column.origin === 'frozen' ? row : derived
    if (!(column.name in from)) throw new DatasetIncoherent(`column ${column.name} (${column.origin}) has no value`)
    const value = from[column.name]
    if (value === null || value === undefined) return null
    if (typeof value === 'string') return value
    if (typeof value === 'number' && Number.isSafeInteger(value)) return String(value)
    throw new DatasetIncoherent(`column ${column.name} holds ${typeof value}, not text or an integer`)
  })
}

const text = (value: unknown): string => {
  if (typeof value !== 'string') throw new DatasetIncoherent(`expected text, got ${typeof value}`)
  return value
}

const dayKey = (row: ViewRow): string => `${text(row.account_id)}|${text(row.journal_day)}`
