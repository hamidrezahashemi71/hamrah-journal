import { parseMoneyToMinor } from '../../../shared/money.ts'
import { count, hundredths, integer, money, required, rowsOfView, scaledPrices, StatsRefused, tokens, yesNo, type Table } from './read-cells.ts'

export { StatsRefused, type Table } from './read-cells.ts'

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
  // STATS-1B (D-905 … D-907)
  readonly plan_card_id: string | null
  readonly lots_hundredths: number | null
  readonly mfe_minor: number | null
  readonly mfe_r_hundredths: number | null
  readonly capture_hundredths: number | null
  readonly pyramid_id: string | null
  readonly leg_index: number | null
  readonly entry_level_atr_hundredths: number | null
  readonly entry_far: boolean | null
  readonly panel_lots_hundredths: number | null
  // GREEN-4 (D-983)
  readonly order_type: string | null
  // STATS-1C (D-987): entry, stop and target at one scale, for the R:R its prices planned
  readonly prices: readonly [number, number, number] | null
  // PLAY-1A (D-991): the play — the setup's name — and its version, apart
  readonly setup_name: string | null
  readonly setup_version: string | null
  /** His own tags on the card, in his order (HOUG-1, D-1027) — the export's one-per-line cell. */
  readonly tags: readonly string[]
  /**
   * PLAYS-1C (D-1003): the R a risk he typed afterwards gives — the export's `r_typed`, read under a name of its own so no
   * figure computed from `r_hundredths` can be handed it. Only `typed_later` reads it (`typed-risk-apart.test.ts`).
   */
  readonly typed_later_r_hundredths: number | null
  // UX-10B item 7 (D-1018): what the trade table widens with — the prices as the dataset spells them, never parsed
  readonly symbol: string | null
  readonly direction: string | null
  readonly entry: string | null
  readonly stop: string | null
  readonly target: string | null
  readonly swap_minor: number | null
  readonly commission_minor: number | null
  /** SETUP-BULK-1 (D-1187): its play was put on it after it had closed; null when it names none. */
  readonly setup_named_after_close: boolean | null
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
  readonly end_moods: readonly string[]
  readonly reentry_gap_min: number | null
}

export interface PlanRow {
  readonly card_id: string
  readonly journal_day: string
  readonly missed_at: string | null
  readonly hypo_outcome: string | null
  readonly grade: string | null
  // PLAY-1A (D-991, D-994): its play, and a missed plan's hypothetical R — never a trade's, never money
  readonly setup_name: string | null
  readonly setup_version: string | null
  readonly hypo_r_hundredths: number | null
  /** It has two targets now (PLAN-PARTS-2): its verdict knows its first target alone, so no average holds its R (D-1248). */
  readonly two_targets: boolean
  readonly analysis_to_plan_s: number | null
  readonly plan_to_send_s: number | null
}

export interface Who {
  readonly account_id: string
  readonly mode: 'WORK' | 'SIM'
  readonly actor: 'OWNER' | 'MECHANICAL'
  readonly currency: string
}

/**
 * **The account, mode and actor every row shares** — WORK and SIM, his rows and the mechanical player's, are never
 * read into one report (SIM-D3, D-882). Every row must be the named account's, in its mode and currency, and of one
 * actor; an account with no row yet is his (`OWNER`) in its own mode — or, for the mechanical player's twin before its
 * first plan, `MECHANICAL` (`emptyAs`, STATS-1B: a twin holds no card until the detector fires; data-integrity-reviewer,
 * M1). `v_breakouts` carries no currency, and is held to the rest by account, mode and actor (STATS-1B reads it).
 */
export function whoOf(tables: readonly Table[], account: Omit<Who, 'actor'>, emptyAs: Who['actor'] = 'OWNER'): Who {
  const rows = ['v_trades_enriched', 'v_plans_enriched', 'v_days'].flatMap((view) => rowsOfView(tables, view))
  const seen = new Set(rows.map((cell) => [cell('account_id'), cell('mode'), cell('currency'), cell('actor')].join('|')))
  if (seen.size > 1) throw new StatsRefused(`the rows hold ${[...seen].join(', ')} — one account, one mode and one actor only`)
  const [only] = [...seen]
  const who: Who = only === undefined ? { ...account, actor: emptyAs } : checked(only, account)
  for (const cell of rowsOfView(tables, 'v_breakouts')) {
    const row = [cell('account_id'), cell('mode'), cell('actor')].join('|')
    if (row !== [who.account_id, who.mode, who.actor].join('|')) throw new StatsRefused(`a breakout row is ${row}, not ${who.account_id} in ${who.mode} as ${who.actor}`)
  }
  return who
}

function checked(only: string, account: Omit<Who, 'actor'>): Who {
  const [id, mode, currency, actor] = only.split('|')
  if (id !== account.account_id || mode !== account.mode || currency !== account.currency) {
    throw new StatsRefused(`the rows are ${only}, not account ${account.account_id} in ${account.mode} and ${account.currency}`)
  }
  if (actor !== 'OWNER' && actor !== 'MECHANICAL') throw new StatsRefused(`unknown actor ${actor ?? ''}`)
  return { ...account, actor }
}

export function tradeRows(tables: readonly Table[]): TradeRow[] {
  return rowsOfView(tables, 'v_trades_enriched').map((cell) => ({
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
    setup_outside: yesNo(cell('setup_outside'), 'setup_outside'),
    plan_adherence: cell('plan_adherence'),
    gates: tokens(cell('gates_at_fill')),
    closed_at: cell('closed_at'),
    closed_day: cell('closed_day'),
    plan_card_id: cell('from_plan_card_id'),
    lots_hundredths: hundredths(cell('lots')),
    mfe_minor: money(cell('mfe_money')),
    mfe_r_hundredths: hundredths(cell('mfe_r')),
    capture_hundredths: hundredths(cell('capture_pct')),
    pyramid_id: cell('pyramid_id'),
    leg_index: integer(cell('leg_index')),
    entry_level_atr_hundredths: hundredths(cell('entry_level_atr')),
    entry_far: yesNo(cell('entry_far'), 'entry_far'),
    panel_lots_hundredths: hundredths(cell('panel_lots')),
    order_type: cell('order_type'),
    prices: scaledPrices(cell('entry'), cell('stop'), cell('target')),
    setup_name: cell('setup_name'),
    setup_version: cell('setup_version'),
    tags: cell('tags')?.split(String.fromCharCode(10)) ?? [],
    typed_later_r_hundredths: hundredths(cell('r_typed')),
    symbol: cell('symbol'),
    direction: cell('direction'),
    entry: cell('entry'),
    stop: cell('stop'),
    target: cell('target'),
    swap_minor: money(cell('swap')),
    commission_minor: money(cell('commission')),
    setup_named_after_close: yesNo(cell('setup_named_after_close'), 'setup_named_after_close'),
  }))
}

export function dayRows(tables: readonly Table[]): DayRow[] {
  return rowsOfView(tables, 'v_days').map((cell) => ({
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
    end_moods: tokens(cell('end_moods')),
    reentry_gap_min: integer(cell('reentry_gap_min')),
  }))
}

export function planRows(tables: readonly Table[]): PlanRow[] {
  return rowsOfView(tables, 'v_plans_enriched').map((cell) => ({
    card_id: required(cell('card_id'), 'card_id'),
    journal_day: required(cell('journal_day'), 'journal_day'),
    missed_at: cell('missed_at'),
    hypo_outcome: cell('hypo_outcome'),
    setup_name: cell('setup_name'),
    setup_version: cell('setup_version'),
    hypo_r_hundredths: hundredths(cell('hypo_r')),
    two_targets: cell('part1_lots') !== null, // never `target2`: it is empty too where the account defines no such symbol
    grade: cell('grade'),
    analysis_to_plan_s: integer(cell('analysis_to_plan_s')),
    plan_to_send_s: integer(cell('plan_to_send_s')),
  }))
}
