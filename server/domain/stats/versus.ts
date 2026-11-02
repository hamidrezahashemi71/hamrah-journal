import type { Versus } from '../../../shared/schemas/stats-blocks.ts'
import { amountOf } from './arithmetic.ts'
import { planRows, StatsRefused, tradeRows, whoOf, type Table, type Who } from './rows.ts'

/** One side of the pair: its account as the route knows it, and its own datasets — read apart, never merged. */
export interface PairSide {
  readonly account: Omit<Who, 'actor'>
  readonly tables: readonly Table[]
}

/** His SIM account and its twin, the mechanical player's (SIM-4, `sim_players`). */
export interface Pair {
  readonly mine: PairSide
  readonly player: PairSide
}

/**
 * **«مکانیکی در برابر من» — the same days, the same detector, his discretion against none** (SIM-4's WHY; the owner's
 * ruling Q3 of 2026-11-02; D-907). Only inside the simulator, only for a live pair. The days are the range's journal days
 * on which the player placed a plan; on those days, his closed trades beside the player's — each side's n, sum and
 * mean, money first (R5). **Never merged** (SIM-D4, D-882): each side's datasets pass `whoOf` alone, his as OWNER and
 * the player's as MECHANICAL, in SIM, in one currency — anything else is refused — and this is the only function of
 * the report that reads the player's rows.
 */
export function versusOf(pair: Pair, from: string, to: string): Versus {
  const mine = whoOf(pair.mine.tables, pair.mine.account)
  // the route paired it by `sim_players`: before its first plan the twin holds no row, and is still the player
  const player = whoOf(pair.player.tables, pair.player.account, 'MECHANICAL')
  if (mine.actor !== 'OWNER' || player.actor !== 'MECHANICAL') throw new StatsRefused(`the pair is ${mine.actor} beside ${player.actor} — his rows beside the player's only`)
  if (mine.mode !== 'SIM' || player.mode !== 'SIM') throw new StatsRefused('«مکانیکی در برابر من» compares simulator days only')
  if (mine.currency !== player.currency) throw new StatsRefused(`the pair is in ${mine.currency} and ${player.currency}`)
  const days = new Set(planRows(pair.player.tables).map((plan) => plan.journal_day).filter((day) => day >= from && day <= to))
  const closedOn = (tables: readonly Table[]) => tradeRows(tables).flatMap((trade) =>
    trade.closed && trade.net_minor !== null && days.has(trade.journal_day) ? [{ net_minor: trade.net_minor, r_hundredths: trade.r_hundredths }] : [])
  return { days_n: days.size, mine: amountOf(closedOn(pair.mine.tables)), player: amountOf(closedOn(pair.player.tables)) }
}
