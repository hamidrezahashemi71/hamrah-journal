import { definitionFor } from '../../shared/instrument-definition.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { isLiveAt } from '../../shared/schemas/executor-order.ts'
import type { LivePosition } from '../../shared/schemas/live.ts'
import type { Db } from '../db/connection.ts'
import { isPlan, isTrade } from '../domain/day-review/input.ts'
import { getCard, listCardsByDay } from '../repository/cards.ts'
import { getContextProposal } from '../repository/context-proposals.ts'
import { listDayContexts } from '../repository/day-contexts.ts'
import { listUnendedOrders } from '../repository/executor-orders.ts'
import { listInstruments } from '../repository/instruments.ts'
import { listOpenPlans } from '../repository/open-plans.ts'
import { listPrepRunsOfDay } from '../repository/prep.ts'
import type { ScanIo } from './memory.ts'
import { symbolOfDay } from './read.ts'

/**
 * **The symbols whose file pair this look writes** (DAY-SYMBOLS-1 Part S, D-1224), in the order they are written:
 * 1. the day's own symbol, pinned at the account's first look of the day, so a reader of one file keeps its file;
 * 2. then, alphabetically, every other symbol the account defines that is in play now (an open plan, a live executor
 *    order, a position in the guard's own read), that the broker day names (its proposal, a prep run, a call, a TRADE,
 *    PLAN or ANALYSIS card), or that already has a file of this broker day, which it keeps to the day's end.
 *
 * The day's names are read here and not through `daySymbolsOf`: that rule gives a day which names nothing one symbol by
 * a fallback, and a fallback must never add a file beside the pinned one. A pending order placed by hand is not seen:
 * the guard's `/live` read holds positions only.
 */
export function symbolsOfLook(io: ScanIo, account: Account, login: number, day: string, positions: readonly LivePosition[]): string[] {
  const own = pinnedSymbol(io, account, day)
  const kept = [...io.memory.notEnded.values()].filter((entry) => entry.login === login && entry.brokerDay === day).map((entry) => entry.symbol)
  const others = new Set([...inPlay(io, account, positions), ...namedByDay(io.db, account.id, day), ...kept])
  if (own !== null) others.delete(own)
  const sorted = [...others].sort((a, b) => (a < b ? -1 : 1)) // by code unit: the order never moves with a locale
  return own === null ? sorted : [own, ...sorted]
}

/** The day's symbol, pinned at the account's first look of the day. */
function pinnedSymbol(io: ScanIo, account: Account, day: string): string | null {
  const pinned = io.memory.symbols.get(account.id)
  if (pinned?.day === day) return pinned.symbol
  const symbol = symbolOfDay(io.db, account, day)
  if (symbol !== null) io.memory.symbols.set(account.id, { day, symbol })
  return symbol
}

function inPlay({ db, nowMs }: ScanIo, account: Account, positions: readonly LivePosition[]): string[] {
  const ordered = listUnendedOrders(db, account.id).filter((order) => isLiveAt(order, nowMs))
    .map((order) => (order.plan_card_id === null ? null : (getCard(db, order.plan_card_id)?.symbol ?? null)))
  return definedOnly(db, account.id, [...listOpenPlans(db, account.id).filter(isPlan).map((plan) => plan.symbol), ...ordered, ...positions.map((position) => position.symbol)])
}

function namedByDay(db: Db, accountId: string, day: string): string[] {
  return definedOnly(db, accountId, [
    getContextProposal(db, accountId, day)?.symbol ?? null,
    ...listPrepRunsOfDay(db, accountId, day).map((run) => run.symbol),
    ...listDayContexts(db, accountId, day).map((call) => call.symbol),
    ...listCardsByDay(db, accountId, day).map(symbolOfCard),
  ])
}

const symbolOfCard = (card: Card): string | null => card.analysis_symbol ?? (isPlan(card) || isTrade(card) ? card.symbol : null)

function definedOnly(db: Db, accountId: string, names: readonly (string | null)[]): string[] {
  const instruments = listInstruments(db, accountId)
  return names.flatMap((name) => (name !== null && definitionFor(instruments, name) !== null ? [name] : []))
}
