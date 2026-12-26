import { PROCESS_CELLS, type ListedTrade, type Process, type ProcessCell } from '../../../shared/schemas/stats-blocks.ts'
import { amountOf } from './arithmetic.ts'
import type { ClosedTrade } from './cells.ts'
import type { TradeRow } from './rows.ts'

/** A fill's judgement against its plan's level: far or not (null: not judgeable), and its distance in ATR hundredths. */
export interface EntryVerdict {
  readonly far: boolean | null
  readonly distance: number | null
}

/**
 * **Each trade's entry verdict — a pyramid add's is its leg 1's** (the owner's ruling D3, 2026-11-02; D-905): an add is
 * placed off the plan's level by design (Addendum B, at +1R), so its own distance says nothing about the entry he
 * planned. `all` is every trade the tables hold, so a leg 1 filed before the range is still found; an add whose leg 1
 * is not there cannot be judged.
 */
export function entryVerdictOf(all: readonly TradeRow[]): (trade: TradeRow) => EntryVerdict {
  const legOne = new Map<string, TradeRow>()
  for (const trade of all) {
    if (trade.pyramid_id === null || trade.leg_index !== 1) continue
    // A two-target plan's halves are both leg 1 (D-1241): the one that filled first speaks for the leg.
    const held = legOne.get(trade.pyramid_id)
    if (held === undefined || Date.parse(trade.occurred_at) < Date.parse(held.occurred_at)) legOne.set(trade.pyramid_id, trade)
  }
  return (trade) => {
    const isAdd = trade.pyramid_id !== null && trade.leg_index !== null && trade.leg_index > 1
    const judged = isAdd ? legOne.get(trade.pyramid_id ?? '') : trade
    return judged === undefined ? { far: null, distance: null } : { far: judged.entry_far, distance: judged.entry_level_atr_hundredths }
  }
}

/**
 * **Process right** (amendment C): he answered «بله» to «طبق پلن بودم؟», no sizing-panel row stood at the fill, the setup
 * was on the account's list, and the fill was within K × ATR of the level its plan was built on. Each must be KNOWN to
 * hold — an unanswered question, an unread setup lock or a fill that cannot be judged is not right, because the four
 * cells take every trade and there is no fifth.
 */
export const processRight = (trade: TradeRow, entry: EntryVerdict): boolean =>
  trade.plan_adherence === 'YES' && trade.gates.length === 0 && trade.setup_outside === false && entry.far === false

const listed = (trade: ClosedTrade): ListedTrade => ({ card_id: trade.card_id, journal_day: trade.journal_day, occurred_at: trade.occurred_at, figure: { ...trade.figure, r_n: trade.figure.r_hundredths === null ? 0 : 1 } })

/**
 * **Jeff's 2×2** (amendment C; D-905) — every closed trade of the range in exactly one cell: process right or broken ×
 * money won (net > 0) or lost (anything else — a breakeven won no money). Each cell its n, sum and mean, money first
 * (R5), and its trades in the order they were entered. No word of judgement: the page's two captions are his.
 */
export function processOf(closed: readonly ClosedTrade[], entryOf: (trade: TradeRow) => EntryVerdict): Process {
  const cells = new Map<ProcessCell, ClosedTrade[]>(PROCESS_CELLS.map((cell) => [cell, []]))
  for (const trade of closed) {
    const cell: ProcessCell = `${processRight(trade, entryOf(trade)) ? 'RIGHT' : 'BROKEN'}_${trade.figure.net_minor > 0 ? 'WON' : 'LOST'}`
    cells.get(cell)?.push(trade)
  }
  const of = (cell: ProcessCell) => {
    const trades = [...(cells.get(cell) ?? [])].sort((a, b) => Date.parse(a.occurred_at) - Date.parse(b.occurred_at) || (a.card_id < b.card_id ? -1 : 1))
    return { amount: amountOf(trades.map((trade) => trade.figure)), trades: trades.map(listed) }
  }
  return { RIGHT_WON: of('RIGHT_WON'), RIGHT_LOST: of('RIGHT_LOST'), BROKEN_WON: of('BROKEN_WON'), BROKEN_LOST: of('BROKEN_LOST') }
}
