import type { CardKindId } from '../../../shared/card-kinds/types.ts'
import type { CompletionRow, CompletionState } from '../../../shared/schemas/completion.ts'
import { DirectionSchema } from '../../../shared/schemas/primitives.ts'
import { money, required, rowsOfView, StatsRefused, type Cell, type Table } from './read-cells.ts'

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

/** A plan's closure is its closer's: his «کنار گذاشتم» or the sweep's withdrawal, else the broker's (canceled, expired, rejected). */
function planState(cell: Cell): CompletionState {
  const state = required(cell('state'), 'state')
  if (state !== 'closed') return known(PLAN_STATES, state)
  return cell('closure_source') === 'WITHDRAWN' ? 'WITHDRAWN' : 'NOT_FILLED'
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
