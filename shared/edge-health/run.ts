import { brokerDayOfUnix, brokerDayStart, DAY_SECONDS } from '../broker-day.ts'
import type { InstrumentSpec } from '../risk.ts'
import type { Direction } from '../schemas/primitives.ts'
import { m5FromM1, M1_SECONDS, type OhlcBar } from '../sp2l/bars.ts'
import { contextDueAt, contextReadWindow, proposeContext } from '../sp2l/context-proposal.ts'
import { detectSp2l } from '../sp2l/detect.ts'
import { floorDiv } from '../sp2l/params.ts'
import { BP, exact, HUNDREDTHS, roundHalfAway, SIGNAL1_PYRAMID, type Signal1Pyramid } from './params.ts'
import { legNetMinor, spreadWithoutBars, walkHit, type LegExit, type Spread } from './walk.ts'

/**
 * **The declared candidate over a run of broker days — `pyramid_run.py`'s account loop** (SIG-C item 1, D-886). Pure.
 *
 * - **The day's direction** is the 09:30 proposal of its own bars (`proposeContext`, SIG-A's — the October file's 13
 *   labels): UP trades LONG, DOWN trades SHORT; RANGE or unknown is a day the reference skips (`TR`).
 * - **The hits** are `detectSp2l` over all the bars at once — by row across days, the script's `iloc` — kept on their
 *   day's side.
 * - **A hit is taken** unless a trade is still open (the next signal bar is the one after the exit), the day already has
 *   two, or its realised net is at −2 % of its opening balance or worse; then if E1 fills and leg 1's lots reach the
 *   minimum: ⌊1 % of the opening balance ÷ (risk × contract)⌋ to the lot step, straight from the balance (the script
 *   floors its unrounded float, so no rounded budget comes between). Leg 2 is ⌊½ leg 1⌋.
 * - **R** = net ÷ 1 % of the opening balance, hundredths, half away from zero; the balance compounds.
 * - **Max DD** is the reference's own: close-to-close over the days with a trade, the peak taken from the first such
 *   day's close (`eq.cummax()` of `account_days.balance`) — so a loss on the first trading day is not a drawdown from
 *   the start. Ported as it computes it; a different measure would be a different candidate (R1).
 */

export interface EdgeTrade {
  readonly day: string
  readonly side: Direction
  readonly signal_time: number
  readonly fill_time: number
  readonly exit_time: number
  readonly e1_scaled: number
  readonly sl_scaled: number
  readonly tp_scaled: number
  readonly lots_hundredths: number
  readonly outcome: LegExit
  readonly exit_scaled: number
  readonly leg2_time: number | null
  readonly lots2_hundredths: number
  readonly net_minor: number
  readonly r_hundredths: number
  readonly day_open_minor: number
}

export interface HourRow {
  readonly hour: number
  readonly trades: number
  readonly sum_r_hundredths: number
  readonly net_minor: number
}

export interface EdgeRun {
  readonly days: number
  readonly trend_days: number
  readonly trades: readonly EdgeTrade[]
  readonly sum_r_hundredths: number
  readonly net_minor: number
  readonly end_balance_minor: number
  readonly max_dd_bp: number
  readonly max_dd_minor: number
  readonly by_hour: readonly HourRow[]
}

export interface EdgeInput {
  readonly bars: readonly OhlcBar[]
  readonly instrument: InstrumentSpec
  /** The spread at a row, when the bars carry one (his export files do; MetaTrader's `/bars` does not). */
  readonly spreadAt?: (row: number) => Spread
}

/** The 09:30 direction of each broker day the bars hold, in bar order: `null` for a day the reference skips. */
export function dayDirections(bars: readonly OhlcBar[]): ReadonlyMap<string, Direction | null> {
  const directions = new Map<string, Direction | null>()
  let start = 0
  while (start < bars.length) {
    const dayStart = brokerDayStart((bars[start] as OhlcBar).time)
    let end = start
    while (end < bars.length && (bars[end] as OhlcBar).time < dayStart + DAY_SECONDS) end += 1
    const { from, to } = contextReadWindow(dayStart)
    const window = bars.slice(start, end).filter((bar) => bar.time >= from && bar.time <= to)
    const proposal = proposeContext(m5FromM1(window, contextDueAt(dayStart)))
    const label = proposal.state === 'proposed' ? proposal.label : null
    directions.set(brokerDayOfUnix(dayStart), label === 'UP' ? 'LONG' : label === 'DOWN' ? 'SHORT' : null)
    start = end
  }
  return directions
}

export function runEdge({ bars, instrument, spreadAt }: EdgeInput, rules: Signal1Pyramid = SIGNAL1_PYRAMID): EdgeRun {
  const directions = dayDirections(bars)
  const rowOf = new Map(bars.map((bar, row) => [bar.time, row]))
  const last = bars.at(-1)
  const hits = last === undefined ? [] : detectSp2l(bars, last.time + M1_SECONDS).filter((hit) => directions.get(brokerDayOfUnix(hit.signal_time)) === hit.side)
  const fallback = spreadWithoutBars(instrument, rules)

  const trades: EdgeTrade[] = []
  let balance = rules.startBalanceMinor
  let nextRow = 0
  for (const hit of hits) {
    const row = rowOf.get(hit.signal_time) as number
    if (row < nextRow) continue
    const day = brokerDayOfUnix(hit.signal_time)
    const today = trades.filter((trade) => trade.day === day)
    const dayOpen = today[0]?.day_open_minor ?? balance
    const dayNet = today.reduce((sum, trade) => sum + trade.net_minor, 0)
    if (today.length >= rules.maxTradesPerDay || dayNet * BP <= -dayOpen * rules.dayStopBp) continue

    const risk = Math.abs(hit.e1_scaled - hit.sl_scaled)
    const lots = toStep(floorDiv(exact(dayOpen * rules.riskBp * instrument.price_scale * HUNDREDTHS, 'lots numerator'), exact(BP * risk * instrument.value_per_unit_minor, 'lots divisor')), instrument)
    if (lots < instrument.min_lot) continue
    const lots2 = toStep(floorDiv(lots * rules.addFraction.num, rules.addFraction.den), instrument)
    const walk = walkHit(bars, row, hit, lots2 >= instrument.min_lot, rules)
    if (walk.state !== 'done') continue

    const spread = spreadAt?.(walk.fill) ?? fallback
    const leg = (entry: number, exit: number, volume: number): number =>
      legNetMinor({ instrument, side: hit.side, entry_scaled: entry, exit_scaled: exit, lots_hundredths: volume, spread }, rules)
    const net = leg(hit.e1_scaled, walk.exit_scaled, lots) + (walk.leg2 === null ? 0 : leg(walk.leg2.entry_scaled, walk.leg2.exit_scaled, lots2))
    trades.push({
      day, side: hit.side, signal_time: hit.signal_time, fill_time: (bars[walk.fill] as OhlcBar).time, exit_time: (bars[walk.exit] as OhlcBar).time,
      e1_scaled: hit.e1_scaled, sl_scaled: hit.sl_scaled, tp_scaled: hit.tp_scaled, lots_hundredths: lots, outcome: walk.outcome,
      exit_scaled: walk.exit_scaled, leg2_time: walk.leg2 === null ? null : (bars[walk.leg2.at] as OhlcBar).time,
      lots2_hundredths: walk.leg2 === null ? 0 : lots2, net_minor: net,
      r_hundredths: roundHalfAway(exact(net * HUNDREDTHS * BP, 'R numerator'), exact(dayOpen * rules.riskBp, 'R divisor')), day_open_minor: dayOpen,
    })
    balance += net
    nextRow = walk.exit + 1
  }
  return {
    days: directions.size,
    trend_days: [...directions.values()].filter((direction) => direction !== null).length,
    trades,
    sum_r_hundredths: trades.reduce((sum, trade) => sum + trade.r_hundredths, 0),
    net_minor: balance - rules.startBalanceMinor,
    end_balance_minor: balance,
    ...maxDrawdown(trades),
    by_hour: byHour(trades),
  }
}

const toStep = (hundredths: number, instrument: InstrumentSpec): number => floorDiv(hundredths, instrument.lot_step) * instrument.lot_step

/** The reference's `mdd`, in basis points truncated, and the money of that day's fall from its peak. */
function maxDrawdown(trades: readonly EdgeTrade[]): { readonly max_dd_bp: number; readonly max_dd_minor: number } {
  const closes = new Map<string, number>()
  for (const trade of trades) closes.set(trade.day, (closes.get(trade.day) ?? trade.day_open_minor) + trade.net_minor)
  let peak: number | null = null
  let worst = { max_dd_bp: 0, max_dd_minor: 0 }
  for (const close of closes.values()) {
    peak = peak === null ? close : Math.max(peak, close)
    const fall = peak - close
    const bp = floorDiv(exact(fall * BP, 'drawdown'), peak)
    if (bp > worst.max_dd_bp) worst = { max_dd_bp: bp, max_dd_minor: fall }
  }
  return worst
}

/** ΣR and Σ money by the signal bar's broker hour — the reference's `By hour (ΣR)`, money beside it (R5). */
function byHour(trades: readonly EdgeTrade[]): readonly HourRow[] {
  const hours = new Map<number, HourRow>()
  for (const trade of trades) {
    const hour = Math.floor((trade.signal_time - brokerDayStart(trade.signal_time)) / 3600)
    const row = hours.get(hour) ?? { hour, trades: 0, sum_r_hundredths: 0, net_minor: 0 }
    hours.set(hour, { hour, trades: row.trades + 1, sum_r_hundredths: row.sum_r_hundredths + trade.r_hundredths, net_minor: row.net_minor + trade.net_minor })
  }
  return [...hours.values()].sort((a, b) => a.hour - b.hour)
}
