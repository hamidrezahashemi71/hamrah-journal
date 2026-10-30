import { brokerDayStart, brokerNowUnix, DAY_SECONDS } from '../../shared/broker-day.ts'
import { clockBasis } from '../../shared/clock-history.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { Db } from '../db/connection.ts'
import { buildMorningPack, D1_BARS, type M1Bar, type MorningPack } from '../domain/ai/morning-pack.ts'
import { listOffsetsFor } from '../repository/broker-clock-offsets.ts'
import { getInstrument, listInstruments } from '../repository/instruments.ts'
import { latestCardSymbol } from '../repository/latest-symbol.ts'
import type { BarsSource } from '../terminal/bars-source.ts'

/**
 * **The morning card's bars, fetched** (AI-1B, D-805): EXIT-PRICE's bars source (`copy_rates_range`, M1, allow-list
 * unchanged, D-474) asked one broker day at a time, today first and back, until 30 days that hold bars are in hand —
 * at most 45 days, so a long holiday cannot make it read forever. Sequential, each read bounded as every bars read is;
 * the first that does not answer ends the attempt, nothing is spent, and the reason names the day it stopped at.
 *
 * The symbol is the owner's ruling (2026-10-28): the account's latest #trade or #plan's, else its only instrument.
 */
export const MORNING_DAYS_MAX = 45

export type MorningPackRead =
  | { readonly ok: true; readonly pack: MorningPack }
  | { readonly ok: false; readonly reason: 'NO_LOGIN' | 'NO_SYMBOL' | 'NO_BARS'; readonly detail: string | null }

export function morningSymbolFor(db: Db, account: Account): string | null {
  const latest = latestCardSymbol(db, account.id)
  if (latest !== null) return latest
  const defined = listInstruments(db, account.id)
  return defined.length === 1 ? (defined[0]?.symbol ?? null) : null
}

/**
 * @param forSymbol the symbol to read — «ساخت #plan» names its scenario's (PLAN-3); absent, the morning card's ruling.
 */
export async function readMorningPack(db: Db, bars: BarsSource, account: Account, now: Date, signal?: AbortSignal, forSymbol?: string): Promise<MorningPackRead> {
  const login = account.mt5_account_number
  const offset = login === null ? undefined : clockBasis(listOffsetsFor(db, account.id, login), null)?.storedFrom?.offset_minutes
  if (offset === undefined) return { ok: false, reason: 'NO_LOGIN', detail: null }
  const symbol = forSymbol ?? morningSymbolFor(db, account)
  const instrument = symbol === null ? null : getInstrument(db, account.id, symbol)
  if (symbol === null || instrument === null) return { ok: false, reason: 'NO_SYMBOL', detail: symbol }

  const nowBroker = brokerNowUnix(now, offset)
  const today = brokerDayStart(nowBroker)
  const m1: M1Bar[] = []
  let daysWithBars = 0
  // Today and the D1_BARS closed days before it that hold bars.
  for (let back = 0; back <= MORNING_DAYS_MAX && daysWithBars < D1_BARS; back += 1) {
    const from = today - back * DAY_SECONDS
    const to = back === 0 ? nowBroker - 1 : from + DAY_SECONDS - 1
    if (to < from) continue
    const reading = await bars.readBars(symbol, from, to, signal)
    if (reading.state !== 'present') return { ok: false, reason: 'NO_BARS', detail: `${String(back + 1)}/${String(MORNING_DAYS_MAX + 1)}` }
    // An answer holding a bar outside the window asked for is refused whole (D-477's rule).
    if (reading.snapshot.bars.some((bar) => bar.time < from || bar.time > to)) return { ok: false, reason: 'NO_BARS', detail: `${String(back + 1)}/${String(MORNING_DAYS_MAX + 1)}` }
    if (reading.snapshot.price_scale !== instrument.price_scale) return { ok: false, reason: 'NO_BARS', detail: 'scale' }
    m1.push(...reading.snapshot.bars)
    if (back > 0 && reading.snapshot.bars.length > 0) daysWithBars += 1
  }
  return { ok: true, pack: buildMorningPack({ symbol, priceScale: instrument.price_scale, m1, nowBroker }) }
}
