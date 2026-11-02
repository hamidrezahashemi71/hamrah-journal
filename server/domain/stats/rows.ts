import { parseMoneyToMinor } from '../../../shared/money.ts'

/**
 * **A dataset as the statistics read it — the CSV's own header and cells** (STATS-1A, D-896). The page's report and
 * a parse of the exported files are the same input, so every figure on the page can be reproduced from the export
 * (UI_DESIGN_SYSTEM §9 P6). Pure: this folder reads no file and no table.
 */
export interface Table {
  readonly view: string
  readonly header: readonly string[]
  readonly rows: readonly (readonly (string | null)[])[]
}

/** Why a report was not made — said in a sentence; nothing is shown in its place. */
export class StatsRefused extends Error {}

export interface TradeRow {
  readonly card_id: string
  readonly journal_day: string
  readonly occurred_at: string
  readonly closed: boolean
  readonly net_minor: number | null
  readonly r_hundredths: number | null
  readonly mae_minor: number | null
  readonly setup: string | null
  readonly from_plan: boolean
  readonly plan_age_min: number | null
  readonly entry_type: string | null
  readonly exit_reason: readonly string[]
  readonly exit_why: readonly string[]
  readonly mistake_tags: readonly string[]
  readonly since_last_loss_min: number | null
  readonly trade_no: number | null
  readonly session: string | null
  readonly entry_mood: string | null
  readonly setup_outside: boolean | null
  readonly plan_adherence: string | null
  readonly gates: readonly string[]
  readonly closed_at: string | null
  readonly closed_day: string | null
}

export interface DayRow {
  readonly journal_day: string
  readonly net_minor: number | null
  readonly r_sum_hundredths: number | null
  readonly r_n: number
  readonly initial_minor: number
  readonly balance_start_minor: number
  readonly pnl_day_minor: number
  readonly balance_end_minor: number
  readonly r30_bp: number | null
  readonly r30_basis: string
  readonly r31_bp: number | null
  readonly r31_mode: string
}

export interface PlanRow {
  readonly journal_day: string
  readonly missed_at: string | null
  readonly hypo_outcome: string | null
}

export interface Who {
  readonly account_id: string
  readonly mode: 'WORK' | 'SIM'
  readonly actor: 'OWNER' | 'MECHANICAL'
  readonly currency: string
}

type Cell = (name: string) => string | null

/** The rows of one view, each read by column name; a column the view does not emit is refused, never read as empty. */
function cellsOf(tables: readonly Table[], view: string): Cell[] {
  const table = tables.find((one) => one.view === view)
  if (table === undefined) throw new StatsRefused(`no ${view} dataset`)
  return table.rows.map((row) => (name) => {
    const index = table.header.indexOf(name)
    if (index < 0) throw new StatsRefused(`${view} has no column ${name}`)
    return row[index] ?? null
  })
}

const HUNDREDTHS = /^(-?)(\d+)\.(\d{2})$/

/** A two-place decimal (R) to integer hundredths — the export prints it so (`formatScaled`), digit by digit. */
function hundredths(text: string | null): number | null {
  if (text === null) return null
  const match = HUNDREDTHS.exec(text)
  if (match === null) throw new StatsRefused(`not a two-place figure: ${text}`)
  const [, sign, whole = '0', fraction = '00'] = match
  const value = Number(whole) * 100 + Number(fraction)
  return sign === '-' && value !== 0 ? -value : value
}

const money = (text: string | null): number | null => (text === null ? null : parseMoneyToMinor(text))
const integer = (text: string | null): number | null => {
  if (text === null) return null
  if (!/^-?\d+$/.test(text)) throw new StatsRefused(`not an integer: ${text}`)
  return Number(text)
}
const tokens = (text: string | null): string[] => (text === null ? [] : text.split(' ').filter((token) => token !== ''))
const required = (text: string | null, name: string): string => {
  if (text === null) throw new StatsRefused(`${name} is empty`)
  return text
}
const count = (text: string | null, name: string): number => {
  const value = required(text, name)
  if (!/^\d+$/.test(value)) throw new StatsRefused(`${name} is not a count: ${value}`)
  return Number(value)
}

/**
 * **The account, mode and actor every row shares** — WORK and SIM, his rows and the mechanical player's, are never
 * read into one report (SIM-D3, D-882). Every row must be the named account's, in its mode and currency, and of one
 * actor; an account with no row yet is his (`OWNER`) in its own mode.
 */
export function whoOf(tables: readonly Table[], account: Omit<Who, 'actor'>): Who {
  const rows = ['v_trades_enriched', 'v_plans_enriched', 'v_days'].flatMap((view) => cellsOf(tables, view))
  const seen = new Set(rows.map((cell) => [cell('account_id'), cell('mode'), cell('currency'), cell('actor')].join('|')))
  if (seen.size > 1) throw new StatsRefused(`the rows hold ${[...seen].join(', ')} — one account, one mode and one actor only`)
  const [only] = [...seen]
  if (only === undefined) return { ...account, actor: 'OWNER' }
  const [id, mode, currency, actor] = only.split('|')
  if (id !== account.account_id || mode !== account.mode || currency !== account.currency) {
    throw new StatsRefused(`the rows are ${only}, not account ${account.account_id} in ${account.mode} and ${account.currency}`)
  }
  if (actor !== 'OWNER' && actor !== 'MECHANICAL') throw new StatsRefused(`unknown actor ${actor ?? ''}`)
  return { ...account, actor }
}

export function tradeRows(tables: readonly Table[]): TradeRow[] {
  return cellsOf(tables, 'v_trades_enriched').map((cell) => ({
    card_id: required(cell('card_id'), 'card_id'),
    journal_day: required(cell('journal_day'), 'journal_day'),
    occurred_at: required(cell('occurred_at'), 'occurred_at'),
    closed: cell('state') === 'closed',
    net_minor: money(cell('net')),
    r_hundredths: hundredths(cell('r')),
    mae_minor: money(cell('mae_money')),
    setup: cell('setup'),
    from_plan: cell('from_plan_card_id') !== null,
    plan_age_min: integer(cell('plan_age_min')),
    entry_type: cell('entry_type'),
    exit_reason: tokens(cell('exit_reason')),
    exit_why: tokens(cell('exit_why')),
    mistake_tags: tokens(cell('mistake_tags')),
    since_last_loss_min: integer(cell('since_last_loss_min')),
    trade_no: integer(cell('trade_no')),
    session: cell('session'),
    entry_mood: cell('entry_mood'),
    setup_outside: cell('setup_outside') === null ? null : cell('setup_outside') === 'Y',
    plan_adherence: cell('plan_adherence'),
    gates: tokens(cell('gates_at_fill')),
    closed_at: cell('closed_at'),
    closed_day: cell('closed_day'),
  }))
}

export function dayRows(tables: readonly Table[]): DayRow[] {
  return cellsOf(tables, 'v_days').map((cell) => ({
    journal_day: required(cell('journal_day'), 'journal_day'),
    net_minor: money(cell('net')),
    r_sum_hundredths: hundredths(cell('r_sum')),
    r_n: count(cell('r_n'), 'r_n'),
    initial_minor: parseMoneyToMinor(required(cell('initial_balance'), 'initial_balance')),
    balance_start_minor: parseMoneyToMinor(required(cell('balance_start'), 'balance_start')),
    pnl_day_minor: parseMoneyToMinor(required(cell('pnl_day'), 'pnl_day')),
    balance_end_minor: parseMoneyToMinor(required(cell('balance_end'), 'balance_end')),
    r30_bp: integer(cell('r30_limit_bp')),
    r30_basis: required(cell('r30_basis'), 'r30_basis'),
    r31_bp: integer(cell('r31_limit_bp')),
    r31_mode: required(cell('r31_mode'), 'r31_mode'),
  }))
}

export function planRows(tables: readonly Table[]): PlanRow[] {
  return cellsOf(tables, 'v_plans_enriched').map((cell) => ({
    journal_day: required(cell('journal_day'), 'journal_day'),
    missed_at: cell('missed_at'),
    hypo_outcome: cell('hypo_outcome'),
  }))
}
