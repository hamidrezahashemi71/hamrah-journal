import { BREAKOUT_COLUMNS } from '../analytics/columns/breakouts.ts'
import { DAY_COLUMNS } from '../analytics/columns/days.ts'
import { PLAN_COLUMNS } from '../analytics/columns/plans.ts'
import { TRADE_COLUMNS } from '../analytics/columns/trades.ts'
import type { Table } from '../domain/stats/rows.ts'

/**
 * **Hand-built datasets for the statistics' unit tests** (STATS-1A) — each header is the real registry's, so a column
 * the statistics read and the export does not write fails here as it would on the page. Cells not named are empty.
 */
export const ACCOUNT_ID = '7d1b2c3e-0000-4000-8000-000000000001'
export const ACCOUNT = { account_id: ACCOUNT_ID, mode: 'WORK', currency: 'USD' } as const

type Cells = Readonly<Record<string, string | null>>

const IDENTITY: Cells = { account_id: ACCOUNT_ID, mode: 'WORK', currency: 'USD', actor: 'OWNER' }

function tableOf(view: string, names: readonly string[], rows: readonly Cells[]): Table {
  for (const row of rows) for (const name of Object.keys(row)) if (!names.includes(name)) throw new Error(`${view} has no column ${name}`)
  return { view, header: names, rows: rows.map((row) => names.map((name) => ({ ...IDENTITY, ...row })[name] ?? null)) }
}

let counter = 0
/** A closed trade of `day`, filled at `hh:mm` UTC, closed ten minutes later, unless the cells say otherwise. */
export function trade(day: string, hhmm: string, cells: Cells = {}): Cells {
  counter += 1
  const closed = `${day}T${hhmm}:00Z`
  return {
    card_id: `t${String(counter).padStart(4, '0')}`, journal_day: day, occurred_at: closed, state: 'closed',
    closed_at: new Date(Date.parse(closed) + 600_000).toISOString(), closed_day: day, ...cells,
  }
}

/** A day row: its balance, flat, with R30 and R31 off — as the export writes one. */
export function day(journalDay: string, cells: Cells = {}): Cells {
  return {
    journal_day: journalDay, trades_n: '0', closed_n: '0', r_n: '0', initial_balance: '10000.00', balance_start: '10000.00',
    pnl_day: '0.00', balance_end: '10000.00', r30_basis: 'equity_sod', r31_mode: 'static', ...cells,
  }
}

/** A #plan of `day`, untaken, unless the cells say otherwise. */
export function plan(day: string, cells: Cells = {}): Cells {
  counter += 1
  return { card_id: `p${String(counter).padStart(4, '0')}`, journal_day: day, occurred_at: `${day}T08:00:00Z`, state: 'open', trades_n: '0', ...cells }
}

/** A `v_breakouts` row of the card `cardId` (a plan's, for BRK-3), with BRK-1's figures and BRK-2's stamp as given. */
export function breakout(cardId: string, day: string, cells: Cells = {}): Cells {
  return { card_id: cardId, journal_day: day, kind: 'PLAN', as_of: `${day}T08:00:00Z`, ...cells }
}

export function tables(input: { trades?: readonly Cells[]; days?: readonly Cells[]; plans?: readonly Cells[]; breakouts?: readonly Cells[] }): Table[] {
  return [
    tableOf('v_trades_enriched', TRADE_COLUMNS.map((column) => column.name), input.trades ?? []),
    tableOf('v_plans_enriched', PLAN_COLUMNS.map((column) => column.name), input.plans ?? []),
    tableOf('v_days', DAY_COLUMNS.map((column) => column.name), input.days ?? []),
    tableOf('v_breakouts', BREAKOUT_COLUMNS.map((column) => column.name), input.breakouts ?? []),
  ]
}
