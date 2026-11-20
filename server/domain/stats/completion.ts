import type { ClosureSource } from '../../../shared/schemas/plan-closure.ts'
import type { CardKindId } from '../../../shared/card-kinds/types.ts'
import { R_MISSING_CAUSES, type RMissingCause } from '../../../shared/r-basis.ts'
import type { CompletionRow, CompletionState, NoRRow } from '../../../shared/schemas/completion.ts'
import { DirectionSchema } from '../../../shared/schemas/primitives.ts'
import { hundredths, money, required, rowsOfView, StatsRefused, type Cell, type Table } from './read-cells.ts'

/**
 * **«تکمیل داده‌ها»'s rows** (PLAYS-1B item 1, D-996) — the cards a press settles, in the order they were listed (oldest
 * first), each drawn from the datasets «آمار» and the export read, so a row's net, state and entry are the figures the
 * card and the page already show. Pure: the listing and the plans' texts are handed in.
 *
 * - A card in `v_trades_enriched` is a trade: `OPEN` or `CLOSED` and, closed, its net; its text is its plan's.
 * - A card in `v_plans_enriched` is a plan: its state as the day's review says it, a closure told apart by who closed it
 *   (`WITHDRAWN` his or the sweep's, `NOT_FILLED` the broker's); its text its own.
 * - **A listed card in neither is refused**, never drawn as a blank row: the listing and the datasets are one snapshot
 *   (`readAnalyticsBeside`), so a miss is a fault to say, not a row to guess.
 */

/** A card the listing found — as `untaggedOf` returns it. */
export interface Listed {
  readonly card_id: string
  readonly kind: CardKindId
  readonly plan_card_id: string | null
}

/** A text's first line that says something, at most this many characters: the row is one line, clipped by the page. */
export const PLAN_TEXT_MAX = 200

export function firstLine(text: string): string {
  const line = text.split('\n').map((one) => one.trim()).find((one) => one !== '') ?? ''
  return Array.from(line).slice(0, PLAN_TEXT_MAX).join('')
}

const byId = (cells: readonly Cell[]): ReadonlyMap<string, Cell> => new Map(cells.map((cell) => [required(cell('card_id'), 'card_id'), cell]))

const TRADE_STATES: Readonly<Record<string, CompletionState>> = { open: 'OPEN', closed: 'CLOSED' }
const PLAN_STATES: Readonly<Record<string, CompletionState>> = { open: 'OPEN', filled: 'FILLED', not_taken: 'NOT_TAKEN', missed: 'MISSED' }

/** A state the view's own vocabulary names, refused by name when it names another (never guessed). */
function known(states: Readonly<Record<string, CompletionState>>, state: string): CompletionState {
  const found = states[state]
  if (found === undefined) throw new StatsRefused(`unknown state ${state}`)
  return found
}

const tradeState = (cell: Cell): CompletionState => known(TRADE_STATES, required(cell('state'), 'state'))

/**
 * A plan's closure is its closer's: his «کنار گذاشتم» or the sweep's withdrawal, «منقضی شد», a plan that closed by itself
 * (0077, UX-11A1), else the broker's (canceled, expired, rejected). A source the view names and this does not is refused.
 */
// Typed by source (data-integrity-reviewer's minor 9): a closure source with no state of its own does not compile.
const CLOSURE_STATES: Readonly<Record<ClosureSource, CompletionState>> = { WITHDRAWN: 'WITHDRAWN', EXPIRED: 'EXPIRED', LAPSED: 'LAPSED', STRUCTURAL: 'STRUCTURAL', BROKER: 'NOT_FILLED' }

function planState(cell: Cell): CompletionState {
  const state = required(cell('state'), 'state')
  if (state !== 'closed') return known(PLAN_STATES, state)
  return known(CLOSURE_STATES, required(cell('closure_source'), 'closure_source'))
}

export function completionRowsOf(tables: readonly Table[], listed: readonly Listed[], texts: ReadonlyMap<string, string>): CompletionRow[] {
  const trades = byId(rowsOfView(tables, 'v_trades_enriched'))
  const plans = byId(rowsOfView(tables, 'v_plans_enriched'))
  return listed.map((card) => {
    const trade = trades.get(card.card_id)
    const plan = plans.get(card.card_id)
    const cell = trade ?? plan
    if (cell === undefined) throw new StatsRefused(`card ${card.card_id} is listed but has no row in the datasets`)
    const direction = cell('direction')
    const textOf = trade === undefined ? card.card_id : card.plan_card_id
    return {
      card_id: card.card_id,
      kind: card.kind,
      journal_day: required(cell('journal_day'), 'journal_day'),
      occurred_at: required(cell('occurred_at'), 'occurred_at'),
      direction: direction === null ? null : DirectionSchema.parse(direction),
      symbol: cell('symbol'),
      entry: cell('entry'),
      state: trade === undefined ? planState(cell) : tradeState(cell),
      net_minor: trade === undefined ? null : money(trade('net')),
      plan_text: textOf === null ? '' : firstLine(texts.get(textOf) ?? ''),
    }
  })
}

/**
 * **The range's closed trades with no R from a stop** (PLAYS-1C, D-1001, D-1002) — the second section, oldest first: each
 * closed `v_trades_enriched` row of `from`…`to` whose `r` is empty — the trades «آمار» counts as «R نامعلوم» — with its
 * cause (`r_missing`) and, once he typed one, his risk and the R it gives, from the same row (`risk_typed`, `r_typed`),
 * and the moment from the card (`typedAt`, read in the same snapshot). What is listed untyped is what his press can type
 * (`card-risk-typed.ts` reads the same facts). A row whose cells disagree — no cause, a typed risk with no moment — is
 * refused, never drawn.
 */
export function noRRowsOf(tables: readonly Table[], from: string, to: string, typedAt: ReadonlyMap<string, string>): NoRRow[] {
  return rowsOfView(tables, 'v_trades_enriched')
    .filter((cell) => cell('state') === 'closed' && cell('r') === null)
    .map((cell) => ({ cell, day: required(cell('journal_day'), 'journal_day'), at: required(cell('occurred_at'), 'occurred_at') }))
    .filter(({ day }) => day >= from && day <= to)
    .sort((a, b) => (a.day === b.day ? Date.parse(a.at) - Date.parse(b.at) : a.day < b.day ? -1 : 1))
    .map(({ cell, day, at }) => {
      const id = required(cell('card_id'), 'card_id')
      const net = money(cell('net'))
      if (net === null) throw new StatsRefused(`closed trade ${id} has no net`)
      const direction = cell('direction')
      return {
        card_id: id, journal_day: day, occurred_at: at,
        direction: direction === null ? null : DirectionSchema.parse(direction),
        symbol: cell('symbol'), entry: cell('entry'), net_minor: net,
        cause: causeOf(id, cell('r_missing')),
        typed: typedOf(id, cell, typedAt),
      }
    })
}

function causeOf(id: string, cause: string | null): RMissingCause {
  const known = R_MISSING_CAUSES.find((one) => one === cause)
  if (known === undefined) throw new StatsRefused(`trade ${id} has no r and no cause for it (${cause ?? 'none'})`)
  return known
}

function typedOf(id: string, cell: Cell, typedAt: ReadonlyMap<string, string>): NoRRow['typed'] {
  const risk = money(cell('risk_typed'))
  if (risk === null) return null
  const r = hundredths(cell('r_typed'))
  const at = typedAt.get(id)
  if (r === null || at === undefined) throw new StatsRefused(`trade ${id} has a typed risk with no R or no moment`)
  return { risk_minor: risk, r_hundredths: r, at }
}
